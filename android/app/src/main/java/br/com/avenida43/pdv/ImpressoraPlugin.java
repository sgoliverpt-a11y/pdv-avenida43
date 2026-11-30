package br.com.avenida43.pdv;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * Ponte entre o PDV (página web) e as impressoras térmicas Bluetooth.
 *
 * Diferente da Web Bluetooth do Chrome, aqui a impressora é lembrada pelo endereço (MAC) e o app
 * conecta sozinho sempre que precisa imprimir, sem pedir toque nem permissão de novo.
 * Prefere o Bluetooth clássico (SPP) e cai para BLE quando a impressora só fala BLE.
 *
 * Tudo roda numa única linha de execução: um envio por vez, na ordem em que chegaram.
 * Depois de 20 s sem uso a conexão é solta, para os outros celulares poderem usar a impressora.
 */
@CapacitorPlugin(
    name = "Impressora",
    permissions = {
        @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN }),
        @Permission(alias = "localizacao", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION })
    }
)
public class ImpressoraPlugin extends Plugin {

    private static final long SOLTAR_DEPOIS_MS = 20_000;

    private final ScheduledExecutorService fila = Executors.newSingleThreadScheduledExecutor();
    private final Map<String, Conexao> conexoes = new HashMap<>();
    /** O que funcionou para cada impressora nesta sessão ("classico" ou "ble"), para não tentar de novo o que falhou */
    private final Map<String, String> meioQueFuncionou = new HashMap<>();
    private ScheduledFuture<?> soltarDepois;

    // ---------- permissões ----------

    private String aliasNecessario() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? "bluetooth" : "localizacao";
    }

    /** true se já pode usar o Bluetooth; senão pede a permissão e o método é chamado de novo depois */
    private boolean temPermissao(PluginCall call) {
        String alias = aliasNecessario();
        if (getPermissionState(alias) == PermissionState.GRANTED) return true;
        requestPermissionForAlias(alias, call, "depoisDaPermissao");
        return false;
    }

    @PermissionCallback
    private void depoisDaPermissao(PluginCall call) {
        if (getPermissionState(aliasNecessario()) != PermissionState.GRANTED) {
            call.reject("Sem permissão de Bluetooth. Toque em Permitir quando o celular perguntar.");
            return;
        }
        switch (call.getMethodName()) {
            case "listar": listar(call); break;
            case "buscar": buscar(call); break;
            case "conectar": conectar(call); break;
            case "enviar": enviar(call); break;
            default: call.resolve();
        }
    }

    private BluetoothAdapter adaptador() {
        BluetoothManager m = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    /** Devolve o adaptador ligado, ou rejeita a chamada com uma mensagem clara */
    private BluetoothAdapter adaptadorLigado(PluginCall call) {
        BluetoothAdapter a = adaptador();
        if (a == null) { call.reject("Este celular não tem Bluetooth."); return null; }
        if (!a.isEnabled()) { call.reject("O Bluetooth do celular está desligado. Ligue e tente de novo."); return null; }
        return a;
    }

    // ---------- métodos chamados pelo PDV ----------

    @PluginMethod
    public void estado(PluginCall call) {
        BluetoothAdapter a = adaptador();
        JSObject r = new JSObject();
        r.put("temBluetooth", a != null);
        r.put("ligado", a != null && a.isEnabled());
        r.put("permissao", getPermissionState(aliasNecessario()) == PermissionState.GRANTED);
        call.resolve(r);
    }

    /** Aparelhos já pareados nas configurações de Bluetooth do celular */
    @SuppressLint("MissingPermission")
    @PluginMethod
    public void listar(PluginCall call) {
        if (!temPermissao(call)) return;
        BluetoothAdapter a = adaptadorLigado(call);
        if (a == null) return;
        JSArray lista = new JSArray();
        for (BluetoothDevice d : a.getBondedDevices()) lista.put(descrever(d, true));
        JSObject r = new JSObject();
        r.put("aparelhos", lista);
        call.resolve(r);
    }

    /** Procura impressoras por perto (BLE e clássico) durante alguns segundos */
    @SuppressLint("MissingPermission")
    @PluginMethod
    public void buscar(PluginCall call) {
        if (!temPermissao(call)) return;
        BluetoothAdapter a = adaptadorLigado(call);
        if (a == null) return;
        final int segundos = Math.max(3, Math.min(20, call.getInt("segundos", 6)));
        final Map<String, JSObject> achados = new LinkedHashMap<>();

        final ScanCallback aoAcharBle = new ScanCallback() {
            @Override
            public void onScanResult(int callbackType, ScanResult result) {
                synchronized (achados) { achados.put(result.getDevice().getAddress(), descrever(result.getDevice(), false)); }
            }
        };
        final BroadcastReceiver aoAcharClassico = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (!BluetoothDevice.ACTION_FOUND.equals(intent.getAction())) return;
                BluetoothDevice d = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                if (d != null) synchronized (achados) { achados.put(d.getAddress(), descrever(d, false)); }
            }
        };

        final BluetoothLeScanner scanner = a.getBluetoothLeScanner();
        try { if (scanner != null) scanner.startScan(aoAcharBle); } catch (Exception ignorado) { /* segue só com o clássico */ }
        try {
            IntentFilter filtro = new IntentFilter(BluetoothDevice.ACTION_FOUND);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getContext().registerReceiver(aoAcharClassico, filtro, Context.RECEIVER_EXPORTED);
            } else {
                getContext().registerReceiver(aoAcharClassico, filtro);
            }
            a.startDiscovery();
        } catch (Exception ignorado) { /* segue só com o BLE */ }

        fila.schedule(() -> {
            try { if (scanner != null) scanner.stopScan(aoAcharBle); } catch (Exception ignorado) { }
            try { a.cancelDiscovery(); } catch (Exception ignorado) { }
            try { getContext().unregisterReceiver(aoAcharClassico); } catch (Exception ignorado) { }
            JSArray lista = new JSArray();
            synchronized (achados) {
                // os pareados também entram (podem não anunciar enquanto estão ligados a outro celular)
                for (BluetoothDevice d : a.getBondedDevices()) if (!achados.containsKey(d.getAddress())) achados.put(d.getAddress(), descrever(d, true));
                for (JSObject o : achados.values()) lista.put(o);
            }
            JSObject r = new JSObject();
            r.put("aparelhos", lista);
            call.resolve(r);
        }, segundos, TimeUnit.SECONDS);
    }

    /** Conecta já (para o teste ficar mais rápido). Não é obrigatório: enviar() conecta sozinho. */
    @PluginMethod
    public void conectar(PluginCall call) {
        if (!temPermissao(call)) return;
        if (adaptadorLigado(call) == null) return;
        final String endereco = call.getString("endereco");
        if (endereco == null) { call.reject("Impressora não informada."); return; }
        fila.execute(() -> {
            try {
                Conexao c = conexao(endereco);
                JSObject r = new JSObject();
                r.put("meio", c.meio());
                call.resolve(r);
            } catch (Exception e) {
                call.reject(mensagem(e));
            } finally {
                agendarSoltar();
            }
        });
    }

    /** Envia os bytes (ESC/POS) para a impressora. Reconecta sozinho se precisar. */
    @PluginMethod
    public void enviar(PluginCall call) {
        if (!temPermissao(call)) return;
        if (adaptadorLigado(call) == null) return;
        final String endereco = call.getString("endereco");
        final String dados64 = call.getString("dados");
        final boolean seguro = Boolean.TRUE.equals(call.getBoolean("seguro", false));
        if (endereco == null || dados64 == null) { call.reject("Impressora ou dados não informados."); return; }
        final byte[] dados = Base64.decode(dados64, Base64.DEFAULT);
        fila.execute(() -> {
            Exception ultimo = null;
            for (int tentativa = 1; tentativa <= 3; tentativa++) {
                try {
                    Conexao c = conexao(endereco);
                    c.escrever(dados, seguro);
                    JSObject r = new JSObject();
                    r.put("meio", c.meio());
                    call.resolve(r);
                    agendarSoltar();
                    return;
                } catch (Exception e) {
                    // conexão caiu ou não abriu: fecha e tenta de novo do começo
                    ultimo = e;
                    fechar(endereco);
                    dormir(600L * tentativa);
                }
            }
            call.reject(mensagem(ultimo));
            agendarSoltar();
        });
    }

    /** Solta a impressora para os outros celulares (depois dos envios que já estão na fila) */
    @PluginMethod
    public void soltar(PluginCall call) {
        final String endereco = call.getString("endereco");
        fila.execute(() -> {
            if (endereco != null) fechar(endereco);
            else fecharTodas();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        fila.execute(this::fecharTodas);
        fila.shutdown();
    }

    // ---------- conexões (sempre dentro da fila) ----------

    @SuppressLint("MissingPermission")
    private Conexao conexao(String endereco) throws Exception {
        Conexao c = conexoes.get(endereco);
        if (c != null && c.aberta()) return c;
        if (c != null) fechar(endereco);

        BluetoothAdapter a = adaptador();
        if (a == null || !a.isEnabled()) throw new Exception("O Bluetooth do celular está desligado. Ligue e tente de novo.");
        BluetoothDevice d = a.getRemoteDevice(endereco);
        try { a.cancelDiscovery(); } catch (Exception ignorado) { }

        String lembrado = meioQueFuncionou.get(endereco);
        int tipo = d.getType();
        boolean tentaClassico = tipo != BluetoothDevice.DEVICE_TYPE_LE && !"ble".equals(lembrado);
        boolean tentaBle = tipo != BluetoothDevice.DEVICE_TYPE_CLASSIC;

        Exception erro = null;
        if (tentaClassico) {
            try {
                c = ConexaoClassica.abrir(d);
                meioQueFuncionou.put(endereco, "classico");
            } catch (Exception e) { erro = e; c = null; }
        }
        if (c == null && tentaBle) {
            try {
                c = ConexaoBle.abrir(getContext(), d);
                meioQueFuncionou.put(endereco, "ble");
            } catch (Exception e) { erro = e; c = null; }
        }
        if (c == null) throw erro != null ? erro : new Exception("Não consegui conectar na impressora.");
        conexoes.put(endereco, c);
        return c;
    }

    private void fechar(String endereco) {
        Conexao c = conexoes.remove(endereco);
        if (c != null) c.fechar();
    }

    private void fecharTodas() {
        for (Conexao c : conexoes.values()) c.fechar();
        conexoes.clear();
    }

    private void agendarSoltar() {
        if (soltarDepois != null) soltarDepois.cancel(false);
        soltarDepois = fila.schedule(this::fecharTodas, SOLTAR_DEPOIS_MS, TimeUnit.MILLISECONDS);
    }

    // ---------- utilidades ----------

    @SuppressLint("MissingPermission")
    private static JSObject descrever(BluetoothDevice d, boolean pareado) {
        JSObject o = new JSObject();
        o.put("endereco", d.getAddress());
        String nome = null;
        try { nome = d.getName(); } catch (Exception ignorado) { }
        o.put("nome", nome == null || nome.isEmpty() ? d.getAddress() : nome);
        String tipo;
        switch (d.getType()) {
            case BluetoothDevice.DEVICE_TYPE_CLASSIC: tipo = "classico"; break;
            case BluetoothDevice.DEVICE_TYPE_LE: tipo = "ble"; break;
            case BluetoothDevice.DEVICE_TYPE_DUAL: tipo = "duplo"; break;
            default: tipo = "desconhecido";
        }
        o.put("tipo", tipo);
        o.put("pareado", pareado || d.getBondState() == BluetoothDevice.BOND_BONDED);
        return o;
    }

    static void dormir(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    private static String mensagem(Exception e) {
        String m = e == null ? null : e.getMessage();
        if (m != null && m.matches("(?s).*[áéíóúãõçÁÉÍÓÚ].*")) return m; // já é nossa
        return "Não consegui falar com a impressora. Veja se está ligada e perto do celular e tente de novo."
            + (m == null ? "" : " (" + m + ")");
    }
}
