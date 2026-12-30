import { useEffect } from 'react';

/**
 * A tela ocupa a área visível do aparelho e não rola a página por trás.
 * No celular, quando o teclado abre, a área visível encolhe (visualViewport):
 * a caixa de digitar acompanha e fica sempre logo acima do teclado.
 */
export function useTelaDoApp(ref) {
  useEffect(() => {
    document.body.classList.add('msg-app-aberto');
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return () => document.body.classList.remove('msg-app-aberto');
    const aplicar = () => {
      el.style.setProperty('--msg-vh', `${vv.height}px`);
      el.style.setProperty('--msg-vtopo', `${vv.offsetTop}px`);
    };
    aplicar();
    vv.addEventListener('resize', aplicar);
    vv.addEventListener('scroll', aplicar);
    return () => {
      document.body.classList.remove('msg-app-aberto');
      vv.removeEventListener('resize', aplicar);
      vv.removeEventListener('scroll', aplicar);
    };
  }, [ref]);
}
