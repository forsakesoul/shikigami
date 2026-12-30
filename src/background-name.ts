// What macOS calls the services of Shikigami in its notice and under System Settings > General > Login Items & Extensions (#342).
// It is the name of the program that the login item starts. The app's name and icon would need the command to be signed by the
// same developer as the app (Apple's rule for AssociatedBundleIdentifiers), and it has no such signature.
import type { Locale } from "./i18n.ts";

const TEXT: Record<Locale, string> = {
  en: "macOS may tell you that shikigami can run in the background. That is this service. You find it as shikigami in System Settings > General > Login Items & Extensions.",
  zh: "macOS 可能会提示 shikigami 可在后台运行，说的就是这个服务。在「系统设置 > 通用 > 登录项与扩展」里，它的名字也是 shikigami。",
  ja: "shikigami がバックグラウンドで動作できると macOS が知らせることがあります。このサービスのことです。「システム設定 > 一般 > ログイン項目と機能拡張」でも shikigami と表示されます。",
  es: "macOS puede avisar de que shikigami puede ejecutarse en segundo plano. Es este servicio. En Ajustes del Sistema > General > Ítems de inicio y extensiones también se llama shikigami.",
};
/** A line to put under "installed", empty where the system says nothing. */
export const backgroundName = (lang: Locale, platform: NodeJS.Platform = process.platform): string => (platform === "darwin" ? "\n" + TEXT[lang] : "");
