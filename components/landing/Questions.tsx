"use client";

const OUT = "cubic-bezier(.16,1,.3,1)";

/**
 * Common questions as a chat: tap one and the reply pops out of the other side.
 * Still <details>, so it works without scripts and with the browser's own search. The height is
 * animated here because only some browsers can do it in CSS.
 */
export default function Questions({ items }: { items: string[][] }) {
  const toggle = (e: React.MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.parentElement as HTMLDetailsElement;
    const reply = box.querySelector<HTMLElement>(".ask-reply")!;
    if (!reply.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    const closing = box.open && !box.hasAttribute("data-closing");
    // Tapped again halfway: carry on from the height it has now.
    const from = box.open ? reply.offsetHeight : 0;
    reply.getAnimations().forEach((a) => a.cancel());
    box.open = true;
    box.toggleAttribute("data-closing", closing);
    const move = reply.animate({ height: [`${from}px`, closing ? "0px" : `${reply.scrollHeight}px`] }, { duration: closing ? 280 : 450, easing: OUT, fill: closing ? "forwards" : "none" });
    if (closing) move.onfinish = () => { box.open = false; box.removeAttribute("data-closing"); move.cancel(); };
  };

  return <div className="ask">{items.map(([question, answer], i) => <details key={question} open={i === 0} data-arrive="" style={{ "--i": i % 4 } as React.CSSProperties}>
    <summary onClick={toggle}><h3>{question}</h3></summary>
    <div className="ask-reply"><div>
      <p>{answer}</p>
      <img src="/icons/chairs-192.png" alt="" width={40} height={40} loading="lazy" />
    </div></div>
  </details>)}</div>;
}
