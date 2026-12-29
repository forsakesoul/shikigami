// What an open session has to know after an update, one short line a version. Only what changes for an agent: the rest is
// in docs/releases. A version without a line says nothing here. "next" is a line whose version is not known yet: it gets
// its number at the release, and is told to nobody before.
import type { Locale } from "./i18n.ts";

export const news: Record<string, Record<Locale, string>> = {
  next: {
    en: "On-call with Lark can also be installed on Windows, as a trial version: shikigami lark oncall install",
    zh: "飞书值班也能装在 Windows 上了，先是试用版：shikigami lark oncall install",
    ja: "Lark の当番を Windows にもインストールできるようになりました（試験版）: shikigami lark oncall install",
    es: "La guardia con Lark también se puede instalar en Windows, en versión de prueba: shikigami lark oncall install",
  },
  "0.80.0": {
    en: "Somebody's emoji on a Lark message you watch now wakes you too; it may mean done or only seen, so check the chat first",
    zh: "别人在你监听的飞书消息上点表情，现在也会叫醒你；可能是做完了，也可能只是看到了，先看聊天再判断",
    ja: "監視中の Lark メッセージに誰かがリアクションしたときも起こされるようになりました。完了とは限らないので、先にチャットを確認してください",
    es: "Ahora también te despierta una reacción en un mensaje de Lark que vigilas; puede ser que esté hecho o solo visto, así que mira antes el chat",
  },
  "0.79.0": {
    en: "Shikigami now updates itself, so you no longer ask the user whether to upgrade",
    zh: "式神以后会自己更新，不用再问用户要不要升级",
    ja: "式神は自動で更新されるようになりました。更新するかどうかをユーザーに尋ねる必要はありません",
    es: "Shikigami ahora se actualiza solo; ya no hace falta preguntar al usuario si quiere actualizar",
  },
};
