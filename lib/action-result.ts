/** Resultado uniforme que devuelven las server actions que muestran toast. */
export type ActionResult = {
  ok: boolean;
  title: string;
  description?: string;
};
