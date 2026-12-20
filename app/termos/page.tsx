import type { Metadata } from "next";
import PaginaLegal from "@/components/PaginaLegal";

export const metadata: Metadata = { title: "Termos de serviço — Barbearia" };

export default function Termos() {
  return (
    <PaginaLegal titulo="Termos de serviço" atualizado="dezembro de 2026">
      <p>Ao criar uma conta e usar esta aplicação, aceita os termos abaixo.</p>

      <h2>Utilização</h2>
      <ul>
        <li>A aplicação serve para marcar, remarcar e cancelar serviços da barbearia e consultar o cartão de fidelidade.</li>
        <li>Deve indicar dados verdadeiros (nome e WhatsApp) e manter a sua palavra-passe em segurança.</li>
        <li>Cada pessoa deve usar apenas a sua própria conta.</li>
      </ul>

      <h2>Marcações</h2>
      <ul>
        <li>Uma marcação reserva o horário escolhido. Se não puder comparecer, cancele ou remarque com antecedência.</li>
        <li>Faltas repetidas sem aviso podem levar a que a barbearia limite novas marcações.</li>
        <li>O pagamento é feito na barbearia, pelo valor do serviço indicado na marcação.</li>
      </ul>

      <h2>Cartão de fidelidade</h2>
      <p>Os cortes concluídos contam para o cartão de fidelidade. As condições do brinde são definidas pela barbearia e podem ser alteradas.</p>

      <h2>Alterações e encerramento</h2>
      <p>A barbearia pode atualizar estes termos e a aplicação. Pode pedir a eliminação da sua conta a qualquer momento. A conta pode ser suspensa em caso de uso abusivo.</p>

      <h2>Contacto</h2>
      <p>Para dúvidas, fale com a barbearia pelo WhatsApp indicado na página inicial.</p>
    </PaginaLegal>
  );
}
