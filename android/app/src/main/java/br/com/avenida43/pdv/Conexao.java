package br.com.avenida43.pdv;

/** Uma conexão aberta com uma impressora (Bluetooth clássico ou BLE) */
interface Conexao {
    /** Envia todos os bytes; só volta quando terminou (ou lança erro se a conexão caiu) */
    void escrever(byte[] dados, boolean seguro) throws Exception;
    boolean aberta();
    void fechar();
    /** "classico" ou "ble" */
    String meio();
}
