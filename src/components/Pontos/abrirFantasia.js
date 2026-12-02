// Abrir a fantasia de Natal de qualquer lugar (bolinha do feed, aniversariantes...):
// abrirFantasia(id) mostra a de uma pessoa; abrirFantasia() mostra a galera.
// Quem escuta é o GaleriaFantasias, montado no PontosContext no tema de Natal.
export const EVENTO_FANTASIA = 'pts:abrir-fantasia';
export const abrirFantasia = (id = null) => window.dispatchEvent(new CustomEvent(EVENTO_FANTASIA, { detail: { id } }));
