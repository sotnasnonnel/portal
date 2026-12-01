// "Save the date" do PHD Day (18/12) e da festa (19/12), na Home
// (components/AvisoEvento). Abre toda vez que a pessoa entra no portal até o
// dia 17/12, inclusive; do dia 18 em diante não aparece mais. Depois do
// evento, este arquivo, o componente e a imagem podem sair.
const ULTIMO_DIA = '2026-12-17';

// "Toda vez que entrar" = a cada carregamento do portal (login, F5, nova aba).
// Depois de fechado, voltar para a Home na mesma aba não reabre. Guarda o
// fechamento, e não a abertura: a Home pode montar duas vezes no carregamento
// (StrictMode, troca de rota do login) e a segunda montagem perderia o aviso.
let fechouNestaCarga = false;

const hojeLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Se o aviso deve abrir agora (estado inicial da Home). */
export function abrirAvisoEvento() {
  return !fechouNestaCarga && hojeLocal() <= ULTIMO_DIA;
}

/** A pessoa fechou: não reabre até o próximo carregamento do portal. */
export function fecharAvisoEvento() {
  fechouNestaCarga = true;
}
