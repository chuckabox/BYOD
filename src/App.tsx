// / is the site; /j/<code> is the phone page.
import { Phone } from "./phone/Phone.tsx";
import { Site } from "./Site.tsx";

export function App() {
  const join = location.pathname.match(/^\/j\/([A-Za-z]{4})\/?$/);
  return join ? <Phone code={join[1].toUpperCase()} /> : <Site />;
}
