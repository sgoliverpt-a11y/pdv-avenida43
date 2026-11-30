package br.com.avenida43.pdv;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;

import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;

/** Bluetooth clássico (SPP / porta serial): o jeito mais estável de falar com térmicas ESC/POS */
final class ConexaoClassica implements Conexao {

    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    private final BluetoothSocket socket;
    private final OutputStream saida;
    private boolean escreveuAlgo = false;

    private ConexaoClassica(BluetoothSocket socket) throws IOException {
        this.socket = socket;
        this.saida = socket.getOutputStream();
    }

    @SuppressLint("MissingPermission")
    static ConexaoClassica abrir(BluetoothDevice d) throws Exception {
        // 1) o normal; 2) sem criptografia (algumas térmicas baratas só aceitam assim); 3) canal 1 direto
        BluetoothSocket s = null;
        Exception erro = null;
        for (int jeito = 1; jeito <= 3; jeito++) {
            try {
                if (jeito == 1) s = d.createRfcommSocketToServiceRecord(SPP);
                else if (jeito == 2) s = d.createInsecureRfcommSocketToServiceRecord(SPP);
                else s = (BluetoothSocket) d.getClass().getMethod("createRfcommSocket", int.class).invoke(d, 1);
                s.connect();
                return new ConexaoClassica(s);
            } catch (Exception e) {
                erro = e;
                if (s != null) try { s.close(); } catch (IOException ignorado) { }
                s = null;
            }
        }
        throw erro;
    }

    @Override
    public void escrever(byte[] dados, boolean seguro) throws Exception {
        // No modo seguro vai em pedaços pequenos com uma pausa, para impressoras de buffer pequeno
        int pedaco = seguro ? 256 : 2048;
        for (int i = 0; i < dados.length; i += pedaco) {
            int n = Math.min(pedaco, dados.length - i);
            saida.write(dados, i, n);
            if (seguro) ImpressoraPlugin.dormir(25);
        }
        saida.flush();
        escreveuAlgo = true;
    }

    @Override
    public boolean aberta() {
        return socket.isConnected();
    }

    @Override
    public void fechar() {
        // dá tempo de o fim do recibo sair do celular antes de cortar a conexão
        if (escreveuAlgo) ImpressoraPlugin.dormir(1200);
        try { saida.close(); } catch (IOException ignorado) { }
        try { socket.close(); } catch (IOException ignorado) { }
    }

    @Override
    public String meio() {
        return "classico";
    }
}
