/** Веб, Android и iOS собираются из одного проекта. В оболочке Capacitor платформа видна здесь. */
export function isNativeShell(): boolean {
  const platform = window.Capacitor?.getPlatform?.()
  return platform === 'android' || platform === 'ios'
}
