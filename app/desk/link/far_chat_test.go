package link

import "testing"

// What another Mac answers is opened here, so it has to be a chat.
func TestOpensChat(t *testing.T) {
	for page, want := range map[string]bool{
		"lark://applink.larksuite.com/client/chat/open?openChatId=oc_1": true, "lark://applink.feishu.cn/client/chat/open?openChatId=oc_1": true,
		"slack://channel?team=T1&id=C1": true, "whatsapp://send?phone=1": true, "whatsapp://": true,
		"": false, "https://example.com": false, "file:///Applications": false, "lark://applink.feishu.cn.example.com/client/chat/open?": false, "/bin/sh": false,
	} {
		if opensChat(page) != want {
			t.Error(page)
		}
	}
}
