// Placeholder home until piece 8 (the look); /j/<code> is the phone page.
import { Phone } from "./phone/Phone.tsx";

export function App() {
  const join = location.pathname.match(/^\/j\/([A-Za-z]{4})\/?$/);
  if (join) return <Phone code={join[1].toUpperCase()} />;
  return (
    <main>
      <h1>BYOD</h1>
      <p>Bring your own device. You already have one.</p>
    </main>
  );
}
