// / is the site, /play the playground, /codelab the codelab; /j/<code>[/<tag>] is the phone page (/J/ too: the QR spells the link in
// capitals to stay small). The tag says which playground the phone joined through.
import { Phone } from "./phone/Phone.tsx";
import { Codelab } from "./Codelab.tsx";
import { Play } from "./Play.tsx";
import { NotFound, Site } from "./Site.tsx";

export function App() {
  const join = location.pathname.match(/^\/j\/([A-Za-z]{4})(?:\/([A-Za-z]{6}))?\/?$/i);
  if (join) return <Phone code={join[1].toUpperCase()} tag={join[2]?.toUpperCase()} />;
  if (/^\/play\/?$/.test(location.pathname)) return <Play />;
  if (/^\/codelab\/?$/.test(location.pathname)) return <Codelab />;
  return /^\/(index\.html)?$/.test(location.pathname) ? <Site /> : <NotFound />; // server.js sends the same routes 404
}
