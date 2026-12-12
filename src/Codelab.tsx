// /codelab: docs/byod-hardware-101.md drawn in the site's look, built in at build time (so nothing arrives late).
// The file is in QNX's codelab format (a metadata header, ## steps, "Duration:" lines); this reads only the parts
// it uses: headings, paragraphs, lists, code blocks, `code`, **bold** and links.
import { useEffect, useState } from "react";
import md from "../docs/byod-hardware-101.md?raw";
import { Foot, Nav } from "./Site.tsx";

type Step = { title: string; time: string; out: string[] };

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (t: string) => esc(t)
  .replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');

export function parse(src: string) {
  const lines = src.slice(src.indexOf("\n# ") + 1).split(/\r?\n/);
  const meta = Object.fromEntries(src.slice(0, src.indexOf("\n# ")).split(/\r?\n/).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]));
  const steps: Step[] = [];
  let out: string[] = [], para: string[] = [], list = "";
  const endPara = () => { if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`); para = []; };
  const flush = () => { endPara(); if (list) out.push(`</${list}>`); list = ""; };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m: RegExpMatchArray | null;
    if (l.startsWith("```")) {
      flush();
      const code: string[] = [];
      while (i + 1 < lines.length && !lines[++i].startsWith("```")) code.push(lines[i]);
      out.push(`<pre>${esc(code.join("\n"))}</pre>`);
    } else if ((m = l.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/))) { // a picture or a clip on its own line
      flush();
      const src = m[2].replace(/^\.\.\/public\//, "/"), alt = esc(m[1]);
      out.push(src.endsWith(".mp4")
        ? `<figure><video src="${src}" width="720" height="640" muted autoplay loop playsinline preload="metadata" aria-label="${alt}"></video><figcaption>${alt}</figcaption></figure>`
        : `<figure><img src="${src}" width="1440" height="960" alt="${alt}" loading="lazy" /><figcaption>${alt}</figcaption></figure>`);
    } else if ((m = l.match(/^<(\/?)details>$|^<summary>(.*)<\/summary>$/))) {
      // A folded answer, shown blurred in place instead: opening a fold would move everything under it.
      flush();
      out.push(m[2] !== undefined
        ? '<button type="button" class="show" aria-expanded="false"><span>show the answer</span><span>hide the answer</span></button><div class="ans" inert>'
        : m[1] ? "</div></div>" : '<div class="reveal">');
    } else if ((m = l.match(/^(#{1,3}) (.*)/))) {
      flush();
      if (m[1] === "##") { out = []; steps.push({ title: m[2], time: "", out }); }
      else if (m[1] === "###") out.push(`<h3>${inline(m[2])}</h3>`);
    } else if (/^Duration: /.test(l)) {
      if (steps.length) steps[steps.length - 1].time = l.slice(10).trim();
    } else if ((m = l.match(/^(-|\d+\.) (.*)/))) {
      endPara();
      const kind = m[1] === "-" ? "ul" : "ol";
      if (list !== kind) { if (list) out.push(`</${list}>`); out.push(`<${kind}>`); list = kind; }
      out.push(`<li>${inline(m[2])}`);
    } else if (list && /^\s+\S/.test(l)) {
      out[out.length - 1] += " " + inline(l.trim());
    } else if (!l.trim()) {
      flush();
    } else {
      if (list) flush();
      para.push(l.trim());
    }
  }
  flush();
  const minutes = Math.round(steps.reduce((a, s) => { const [mm, ss] = (s.time || "0:00").split(":").map(Number); return a + mm + ss / 60; }, 0));
  return { title: meta.title ?? "", summary: meta.summary ?? "", steps: steps.map((s) => ({ ...s, html: s.out.join("\n") })), minutes };
}

const lab = parse(md);

export function Codelab() {
  const [here, setHere] = useState(1);
  useEffect(() => { document.title = "BYOD codelab: Hardware 101 on QNX 8.0"; }, []);
  useEffect(() => { // reduced motion: the clips wait for a press instead of playing by themselves
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll<HTMLVideoElement>(".lab video").forEach((v) => { v.autoplay = false; v.pause(); v.controls = true; });
  }, []);
  useEffect(() => { // the step whose heading last passed the top third of the screen is the one you're on
    const heads = [...document.querySelectorAll<HTMLElement>(".lab .body h2")];
    const spy = () => {
      const line = innerHeight / 3;
      let n = 1;
      heads.forEach((h, i) => { if (h.getBoundingClientRect().top < line) n = i + 1; });
      setHere(n);
    };
    spy();
    addEventListener("scroll", spy, { passive: true });
    return () => removeEventListener("scroll", spy);
  }, []);
  return (
    <>
      <Nav here="codelab" />
      <main className="lab">
        <h1>{lab.title}</h1>
        <p className="sum">{lab.summary}</p>
        <p className="meta">{lab.steps.length} steps, about {lab.minutes} minutes. We followed it from scratch on a Windows 11 PC.</p>
        <div className="cols">
          <aside aria-label="steps">
            <ol className="toc">
              {lab.steps.map((s, i) => (
                <li key={s.title}>
                  <a href={`#step-${i + 1}`} aria-current={i + 1 === here ? "step" : undefined}>
                    <span className="n">{i + 1}</span>{s.title}<small>{s.time}</small>
                  </a>
                </li>
              ))}
            </ol>
          </aside>
          <article className="body" onClick={(e) => { // the challenge's show-the-answer button
            const b = (e.target as HTMLElement).closest<HTMLButtonElement>(".reveal .show");
            if (!b) return;
            const open = b.getAttribute("aria-expanded") !== "true";
            b.setAttribute("aria-expanded", String(open));
            (b.nextElementSibling as HTMLElement).inert = !open;
          }}>
            {lab.steps.map((s, i) => (
              <section key={s.title} aria-labelledby={`step-${i + 1}`}>
                <h2 id={`step-${i + 1}`}>{i + 1}. {s.title}</h2>
                <div dangerouslySetInnerHTML={{ __html: s.html }} />
              </section>
            ))}
          </article>
        </div>
      </main>
      <Foot />
    </>
  );
}
