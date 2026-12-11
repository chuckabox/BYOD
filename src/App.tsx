// / is the site; /j/<code> is the phone page (/J/ too: the QR spells the link in capitals to stay small).
import { Phone } from "./phone/Phone.tsx";
import { Site } from "./Site.tsx";

export function App() {
  const join = location.pathname.match(/^\/j\/([A-Za-z]{4})\/?$/i);
  return join ? <Phone code={join[1].toUpperCase()} /> : <Site />;
}
