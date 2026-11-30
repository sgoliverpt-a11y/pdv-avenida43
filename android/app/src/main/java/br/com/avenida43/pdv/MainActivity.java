package br.com.avenida43.pdv;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ImpressoraPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
