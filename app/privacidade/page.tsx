import type { Metadata } from "next";
import PaginaLegal from "@/components/PaginaLegal";

export const metadata: Metadata = { title: "Política de privacidade — Barbearia" };

export default function Privacidade() {
  return (
    <PaginaLegal titulo="Política de privacidade" atualizado="dezembro de 2026">
      <p>Esta política explica que dados pessoais a aplicação de marcações da barbearia recolhe, para que os usa e quais são os seus direitos.</p>

      <h2>Que dados recolhemos</h2>
      <ul>
        <li><b>Dados da conta:</b> nome, email e número de WhatsApp. Se entrar com o Google, recebemos apenas o seu nome e o seu email.</li>
        <li><b>Dados das marcações:</b> serviço, barbeiro, data, hora, estado e preço de cada marcação, e a data de nascimento, se a indicar (opcional).</li>
        <li><b>Dados técnicos:</b> preferências guardadas no seu telemóvel (por exemplo, o tema claro ou escuro) e, se ativar os avisos, o identificador do seu dispositivo para notificações.</li>
      </ul>

      <h2>Para que usamos os dados</h2>
      <ul>
        <li>Gerir as suas marcações, remarcações e cancelamentos.</li>
        <li>Enviar lembretes por WhatsApp e avisos sobre as suas marcações.</li>
        <li>Manter o seu cartão de fidelidade e, se indicar a data de nascimento, enviar uma mensagem de aniversário.</li>
        <li>Gerir a barbearia: agenda, faturação e comissões da equipa.</li>
      </ul>
      <p>Não vendemos nem cedemos os seus dados a terceiros para fins de publicidade.</p>

      <h2>Quem trata os dados</h2>
      <p>Os dados ficam guardados num serviço de base de dados seguro (Supabase) e a aplicação é publicada na Vercel. O login com o Google é fornecido pela Google. Estas empresas tratam os dados apenas para o funcionamento da aplicação.</p>

      <h2>Quem pode ver os seus dados</h2>
      <p>Só você vê as suas marcações e o seu cartão de fidelidade. O dono da barbearia vê os dados dos clientes e de todas as marcações. Cada barbeiro vê apenas as marcações da sua agenda.</p>

      <h2>Durante quanto tempo guardamos</h2>
      <p>Guardamos os dados enquanto a conta existir e enquanto forem necessários para a gestão da barbearia. Pode pedir a eliminação da sua conta a qualquer momento.</p>

      <h2>Os seus direitos</h2>
      <p>Pode consultar, corrigir ou pedir a eliminação dos seus dados. Pode corrigir o nome e o WhatsApp no menu da conta (<i>O meu perfil</i>). Para outros pedidos, contacte a barbearia pelo WhatsApp indicado na página inicial.</p>

      <h2>Contacto</h2>
      <p>Para qualquer questão sobre esta política, fale connosco pelo WhatsApp da barbearia, indicado na página inicial da aplicação.</p>
    </PaginaLegal>
  );
}
