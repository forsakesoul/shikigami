// What Shikigami asks Lark for, and why: each command of lark-cli that it runs as the user, with the permissions that command
// checks (lark-cli 1.0.102). Signing in asks for these only, never for all that lark-cli knows (#724). Lark adds what is granted
// to what was granted before, so asking for less takes nothing away. Nobody counts as signed out because one is missing.
//
// A command that is new here fails test/lark-scopes.test.ts until it is in this table.
type Part = "login" | "calendar" | "calendar-write" | "tasks";
const READ = "im:message:readonly im:message.group_msg:get_as_user im:message.p2p_msg:get_as_user im:message.reactions:read", SEND = "im:message.send_as_user im:message";
export const CALLS: Record<Part, Record<string, string>> = {
  login: {
    "im +messages-search": "search:message im:message.reactions:read",
    "im +messages-mget": READ,
    "im +chat-messages-list": READ,
    "im +threads-messages-list": READ,
    "im +messages-resources-download": "im:message:readonly",
    "im +messages-send": SEND,
    "im +messages-reply": SEND,
    // im:message covers these four.
    "im reactions create": "im:message",
    "im reactions delete": "im:message",
    "im pins create": "im:message",
    "im messages delete": "im:message",
    "im reactions list": "im:message.reactions:read",
    "im chats get": "im:chat:read",
    "im +chat-list": "im:chat:read",
    "im +chat-search": "im:chat:read",
    "im +chat-members-list": "im:chat.members:read",
    "im chat.members get": "im:chat.members:read",
    // Groups that a session opens with colleagues (party start, invite).
    "im +chat-create": "im:chat:create_by_user",
    "im +chat-update": "im:chat:update",
    "im chat.members create": "im:chat.members:write_only",
    "contact +search-user": "contact:user:search",
    "contact +get-user": "contact:user.basic_profile:readonly",
  },
  calendar: {
    "calendar calendars primary": "calendar:calendar:read",
    "calendar calendars list": "calendar:calendar:read",
    "calendar calendars get": "calendar:calendar:read",
    "calendar events get": "calendar:calendar.event:read",
    "calendar events instance_view": "calendar:calendar.event:read",
    "calendar freebusys list": "calendar:calendar.free_busy:read",
  },
  "calendar-write": {
    "calendar calendars create": "calendar:calendar:create",
    "calendar calendars patch": "calendar:calendar:update",
    "calendar events create": "calendar:calendar.event:create",
    "calendar events patch": "calendar:calendar.event:update",
    "calendar events delete": "calendar:calendar.event:delete",
  },
  tasks: {
    "task tasks list": "task:task:read",
    "task tasks get": "task:task:read",
    "task comments list": "task:comment:read",
    "task +create": "task:task:write",
    "task +complete": "task:task:write",
    "task +followers": "task:task:write",
    "task +comment": "task:comment:write",
    "task +upload-attachment": "task:attachment:write",
  },
};

/** For `lark-cli auth login --scope`. */
export const scopesOf = (...parts: Part[]): string => [...new Set(parts.flatMap((p) => Object.values(CALLS[p]).flatMap((s) => s.split(" "))))].join(" ");
export const larkLogin = (...parts: Part[]): string[] => ["auth", "login", "--scope", scopesOf(...parts)];
