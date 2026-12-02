import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { supabaseConfigurado } from './lib/supabase'
import { Pdv } from './pdv/Pdv'
import { Admin } from './admin/Admin'
import { Separacao } from './separacao/Separacao'

function Inicio() {
  return (
    <main className="inicio">
      <img src="/logo-192.png" alt="" width="120" height="120" />
      <h1>PDV Avenida 43</h1>
      <p>Casa Albinel de Legumes</p>
      {!supabaseConfigurado && <p className="aviso">Supabase ainda não configurado (.env).</p>}
      <nav>
        <Link className="botao" to="/pdv">Abrir PDV (celular)</Link>
        <Link className="botao secundario" to="/admin">Back office (PC)</Link>
        <Link className="botao secundario" to="/separacao">Tela de separação (tablet)</Link>
      </nav>
    </main>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Inicio />} />
      <Route path="/pdv/*" element={<Pdv />} />
      <Route path="/admin/*" element={<Admin />} />
      <Route path="/separacao" element={<Separacao />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
