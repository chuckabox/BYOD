// The messages between phone, relay and QNX board. Source of truth: PLAN.md, "The contracts". Change it there first.
export type Cap = "motion" | "buttons" | "screen" | "buzz" | "torch" | "sound";
export type PhoneId = string;

// phone -> relay
export type Hello = { t: "hello"; caps: Cap[]; kind: "android" | "iphone" | "other" };
export type Motion = { t: "motion"; seq: number; ms: number; ax: number; ay: number; az: number; beta: number; gamma: number };
export type Button = { t: "button"; id: "A" | "B" | "C" | "D"; down: boolean };

// board -> relay -> phone
export type Buzz = { t: "buzz"; phone: PhoneId; ms: number };
export type Torch = { t: "torch"; phone: PhoneId; on: boolean };
export type Screen = { t: "screen"; phone: PhoneId; text: string };
export type Sound = { t: "sound"; phone: PhoneId; hz: number; ms: number };
// relay -> phone
export type Status = { t: "status"; board: "live" | "gone"; phone?: PhoneId };

export type ToPhone = Buzz | Torch | Screen | Sound | Status;
export type SiteStatus = { live: boolean; phones: number; join?: { code: string; url: string } }; // join: the demo board
