// / is the site, /play the playground; /j/<code>[/<tag>] is the phone page (/J/ too: the QR spells the link in
// capitals to stay small). The tag says which playground the phone joined through.
import { Phone } from "./phone/Phone.tsx";
import { Play } from "./Play.tsx";
import { Site } from "./Site.tsx";

export function App() {
  const join = location.pathname.match(/^\/j\/([A-Za-z]{4})(?:\/([A-Za-z]{6}))?\/?$/i);
  if (join) return <Phone code={join[1].toUpperCase()} tag={join[2]?.toUpperCase()} />;
  return /^\/play\/?$/.test(location.pathname) ? <Play /> : <Site />;
}
