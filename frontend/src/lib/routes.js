export const loadPredictions = () => import("../pages/Predictions");
export function prefetchPredictions() {
  if (!navigator.connection?.saveData) loadPredictions().catch(() => {});
}
