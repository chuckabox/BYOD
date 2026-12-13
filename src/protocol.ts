// The messages between phone, relay and QNX board. The source of truth: change it here first, then the relay and byodd.
export type Cap = "motion" | "buttons" | "screen" | "buzz" | "torch" | "sound";
export type PhoneId = string;

// phone -> relay
export type Hello = { t: "hello"; caps: Cap[]; kind: "android" | "iphone" | "other"; watch?: string; again?: PhoneId }; // watch: the playground's tag; again: the number it had before a lock, wanted back
export type Motion = { t: "motion"; seq: number; ms: number; ax: number; ay: number; az: number; alpha: number; beta: number; gamma: number };
export type Button = { t: "button"; id: "A" | "B" | "C" | "D"; down: boolean };
export type Beat = { t: "beat" }; // from a phone with no motion to send (refused, or none), twice a second, so QNX knows it's still there

// board -> relay -> phone
export type Buzz = { t: "buzz"; phone: PhoneId; ms: number };
export type Torch = { t: "torch"; phone: PhoneId; on: boolean };
export type Screen = { t: "screen"; phone: PhoneId; text: string };
export type Sound = { t: "sound"; phone: PhoneId; hz: number; ms: number };
// relay -> board (byodd). key: a restarted board asks for its code back with ?want=CODE&key=KEY
export type Code = { t: "code"; code: string; url: string; key: string };
// relay -> phone
export type Status = { t: "status"; board: "live" | "gone"; phone?: PhoneId; standin?: true }; // standin: our stand-in answers, not QNX (server/standin.js)

export type ToPhone = Buzz | Torch | Screen | Sound | Status;

// the playground (role=watch) <-> relay. It hears only phones that joined with its tag.
export type Watch = { t: "watch"; code: string; url: string; standin?: true }; // url: the join link with the tag on the end
export type Joined = { t: "joined"; phone: PhoneId; caps: Cap[]; kind: Hello["kind"] };
export type Left = { t: "left"; phone: PhoneId };
export type Prog = "blink" | "button" | "answer" | "buzzer" | "keys" | "theremin"; // the codelab programs byodd can run
export type Running = { t: "running"; phone: PhoneId; prog: Prog | "" }; // byodd -> relay -> the playground: which one runs now
export type ToWatcher = Watch | Joined | Left | Status | ((Motion | Button | Beat) & { phone: PhoneId }) | Buzz | Torch | Screen | Sound | Running;
export type Drop = { t: "drop"; phone: PhoneId }; // the playground disconnects one of its phones; the relay closes it (code 4002)
export type Ask = { t: "ask"; phone: PhoneId; what: "buzz" | "hello" | "torch" | "beep" | "say" | Prog; text?: string }; // say: text for its screen; a Prog starts it, or stops it if it runs // phone: one that joined with this page's tag // QNX does the write (byodd), never the relay
export type SiteStatus = { live: boolean; standin?: true; phones: number; join?: { code: string; url: string } }; // join: the demo board
