import { Banknote, CreditCard, Smartphone } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type Pagamento = "dinheiro" | "orange_money" | "mtn_money" | "outro";

export const METODOS: { k: Pagamento; label: string; icone: LucideIcon }[] = [
  { k: "dinheiro", label: "Dinheiro", icone: Banknote },
  { k: "orange_money", label: "Orange Money", icone: Smartphone },
  { k: "mtn_money", label: "MTN Money", icone: Smartphone },
  { k: "outro", label: "Outro", icone: CreditCard },
];

export const rotuloPagamento = (p?: string | null) => METODOS.find((m) => m.k === p)?.label ?? "Não indicado";
