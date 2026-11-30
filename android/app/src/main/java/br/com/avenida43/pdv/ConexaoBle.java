package br.com.avenida43.pdv;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothProfile;
import android.content.Context;
import android.os.Build;

import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * BLE, para impressoras que não têm Bluetooth clássico.
 * Usa o mesmo serviço/característica validados com as Kapbom (49535343-...) e, se a impressora
 * for outra, a primeira característica onde dá para escrever.
 * Cada pacote espera a confirmação da impressora (sem isso o buffer enche e linhas se perdem).
 */
final class ConexaoBle implements Conexao {

    private static final UUID SERVICO = UUID.fromString("49535343-fe7d-4ae5-8fa9-9fafd205e455");
    private static final UUID CARACTERISTICA = UUID.fromString("49535343-8841-43f4-a8d4-ecbe34729bb3");
    private static final long ESPERA_MS = 10_000;

    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic car;
    private volatile boolean conectada = false;
    private volatile int mtu = 23;
    private volatile int status = 0;
    private volatile CountDownLatch espera;

    private final BluetoothGattCallback retorno = new BluetoothGattCallback() {
        @Override
        public void onConnectionStateChange(BluetoothGatt g, int st, int novoEstado) {
            status = st;
            conectada = novoEstado == BluetoothProfile.STATE_CONNECTED && st == BluetoothGatt.GATT_SUCCESS;
            liberar();
        }

        @Override
        public void onServicesDiscovered(BluetoothGatt g, int st) {
            status = st;
            liberar();
        }

        @Override
        public void onMtuChanged(BluetoothGatt g, int novoMtu, int st) {
            if (st == BluetoothGatt.GATT_SUCCESS) mtu = novoMtu;
            liberar();
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int st) {
            status = st;
            liberar();
        }
    };

    private void liberar() {
        CountDownLatch l = espera;
        if (l != null) l.countDown();
    }

    /** Arma a espera antes de disparar a operação; depois aguarda o retorno */
    private void armar() {
        espera = new CountDownLatch(1);
    }

    private boolean aguardar(long ms) throws InterruptedException {
        return espera.await(ms, TimeUnit.MILLISECONDS);
    }

    @SuppressLint("MissingPermission")
    static ConexaoBle abrir(Context ctx, BluetoothDevice d) throws Exception {
        Exception erro = null;
        // o famoso erro 133 do Android costuma passar na segunda tentativa
        for (int t = 1; t <= 2; t++) {
            ConexaoBle c = new ConexaoBle();
            try {
                c.iniciar(ctx, d);
                return c;
            } catch (Exception e) {
                erro = e;
                c.fechar();
                ImpressoraPlugin.dormir(500);
            }
        }
        throw erro;
    }

    @SuppressLint("MissingPermission")
    private void iniciar(Context ctx, BluetoothDevice d) throws Exception {
        armar();
        gatt = d.connectGatt(ctx, false, retorno, BluetoothDevice.TRANSPORT_LE);
        if (gatt == null) throw new Exception("BLE indisponível");
        if (!aguardar(ESPERA_MS) || !conectada) throw new Exception("BLE não conectou (status " + status + ")");

        armar();
        if (!gatt.discoverServices() || !aguardar(ESPERA_MS) || status != BluetoothGatt.GATT_SUCCESS) {
            throw new Exception("BLE: não achei os serviços da impressora");
        }

        // pacotes maiores quando a impressora aceita (se não responder, segue com 23)
        armar();
        if (gatt.requestMtu(247)) aguardar(3000);

        car = acharCaracteristica();
        if (car == null) throw new Exception("BLE: esta impressora não tem canal de escrita conhecido");
    }

    private BluetoothGattCharacteristic acharCaracteristica() {
        BluetoothGattService s = gatt.getService(SERVICO);
        if (s != null) {
            BluetoothGattCharacteristic c = s.getCharacteristic(CARACTERISTICA);
            if (c != null) return c;
        }
        for (BluetoothGattService sv : gatt.getServices()) {
            String u = sv.getUuid().toString();
            if (u.startsWith("00001800") || u.startsWith("00001801") || u.startsWith("0000180a")) continue; // serviços genéricos
            for (BluetoothGattCharacteristic c : sv.getCharacteristics()) {
                int p = c.getProperties();
                if ((p & (BluetoothGattCharacteristic.PROPERTY_WRITE | BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE)) != 0) return c;
            }
        }
        return null;
    }

    @SuppressLint("MissingPermission")
    @Override
    public void escrever(byte[] dados, boolean seguro) throws Exception {
        boolean comConfirmacao = (car.getProperties() & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0;
        int tipo = comConfirmacao ? BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT : BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE;
        int pedaco = Math.max(20, Math.min(seguro ? 100 : 180, mtu - 3));
        int recusas = 0;
        for (int i = 0; i < dados.length; ) {
            if (!conectada) throw new Exception("disconnected");
            int n = Math.min(pedaco, dados.length - i);
            byte[] parte = new byte[n];
            System.arraycopy(dados, i, parte, 0, n);
            armar();
            boolean aceitou;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                aceitou = gatt.writeCharacteristic(car, parte, tipo) == BluetoothGatt.GATT_SUCCESS;
            } else {
                car.setWriteType(tipo);
                car.setValue(parte);
                aceitou = gatt.writeCharacteristic(car);
            }
            if (!aceitou) {
                // pilha do Bluetooth ocupada: espera um pouco e tenta o mesmo pacote
                if (++recusas > 200) throw new Exception("disconnected");
                ImpressoraPlugin.dormir(30);
                continue;
            }
            if (!aguardar(ESPERA_MS)) throw new Exception("disconnected");
            if (status != BluetoothGatt.GATT_SUCCESS || !conectada) throw new Exception("disconnected");
            i += n;
            recusas = 0;
        }
    }

    @Override
    public boolean aberta() {
        return conectada;
    }

    @SuppressLint("MissingPermission")
    @Override
    public void fechar() {
        conectada = false;
        BluetoothGatt g = gatt;
        gatt = null;
        if (g != null) {
            try { g.disconnect(); } catch (Exception ignorado) { }
            try { g.close(); } catch (Exception ignorado) { }
        }
    }

    @Override
    public String meio() {
        return "ble";
    }
}
