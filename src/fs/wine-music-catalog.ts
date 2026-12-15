/* Wine music catalog: REAL songs (well-known, party-friendly). Everything here was checked on the day it was added:
   - spotifyId: the 22-char Spotify track id, verified against open.spotify.com/oembed (title) and the embed page (artist, duration, explicit flag, album art).
   - yt: the artist/label's OFFICIAL music video, verified through https://www.youtube.com/oembed (title + channel). Songs with no verified official upload have no yt (Get Lucky).
   - art: album art on Spotify's CDN (shown as the cover); rgb: average colour of that art, used for the player background (no canvas CORS needed).
   itunes: the iTunes track id (found with the iTunes Search API), so the live preview lookup can use the Lookup endpoint. Reason: on iPhones itunes.apple.com/search answers a
   301 to a musics:// URL (the Music app), which breaks fetch and JSONP; /lookup does not redirect. Previews are never stored here: the URL is fetched live (see wine-preview.ts). */
export type CatalogEntry = { spotifyId: string; itunes: number; title: string; artist: string; secs: number; explicit: boolean; art: string; rgb: [number, number, number]; q: string; yt?: { id: string; channel: string } };
export const CATALOG: Record<string, CatalogEntry> = {
  a1: { spotifyId: "003vvx7Niy0yvhvHt4a68B", itunes: 1440891171, title: "Mr. Brightside", artist: "The Killers", secs: 223, explicit: false, art: "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e02ccdddd46119a4ff53eaf1f5d", rgb: [152, 182, 218], q: "Mr. Brightside The Killers", yt: {id:"gGdGFtwCNBE", channel:"TheKillersVEVO"} },
  a2: { spotifyId: "0GjEhVFGZW8afUYGChu3Rr", itunes: 1422648513, title: "Dancing Queen", artist: "ABBA", secs: 230, explicit: false, art: "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e0270f7a1b35d5165c85b95a0e0", rgb: [95, 73, 67], q: "Dancing Queen ABBA", yt: {id:"xFrGuyw1V8s", channel:"AbbaVEVO"} },
  a3: { spotifyId: "2grjqo0Frpf2okIBiifQKs", itunes: 1456623340, title: "September", artist: "Earth, Wind & Fire", secs: 215, explicit: false, art: "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e022e7558daae7a80e1f5819aa1", rgb: [210, 98, 23], q: "September Earth, Wind & Fire", yt: {id:"Gs069dndIYk", channel:"EarthWindandFireVEVO"} },
  a4: { spotifyId: "4kbj5MwxO1bq9wjT5g9HaA", itunes: 961298418, title: "Shut Up and Dance", artist: "WALK THE MOON", secs: 199, explicit: false, art: "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02fc39eb9eb3f3824a58f338dc", rgb: [214, 197, 115], q: "Shut Up and Dance WALK THE MOON", yt: {id:"6JCLY0Rlx6Q", channel:"WalkTheMoonVEVO"} },
  a5: { spotifyId: "1NHWG8zxSEypSRF3UufrnO", itunes: 6781079518, title: "Don't Stop Me Now", artist: "Queen", secs: 209, explicit: false, art: "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e026c03b757ece416e014feef5e", rgb: [75, 74, 76], q: "Don't Stop Me Now Queen", yt: {id:"HgzGwKwLmgM", channel:"Queen Official"} },
  b1: { spotifyId: "32OlwWuMpZ6b0aN2RZOeMS", itunes: 943946671, title: "Uptown Funk", artist: "Mark Ronson, Bruno Mars", secs: 270, explicit: false, art: "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e029860171ddfee17f77a570cf6", rgb: [156, 156, 150], q: "Uptown Funk Mark Ronson", yt: {id:"OPf0YbXqDm0", channel:"MarkRonsonVEVO"} },
  b2: { spotifyId: "463CkQjx2Zk1yXoBuierM9", itunes: 1538003843, title: "Levitating", artist: "Dua Lipa, DaBaby", secs: 203, explicit: false, art: "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02e073fc43880772d66ca4c0ff", rgb: [45, 41, 40], q: "Levitating Dua Lipa", yt: {id:"TUVcZfQe-Kw", channel:"Dua Lipa"} },
  b3: { spotifyId: "0VjIjW4GlUZAMYd2vXMi3b", itunes: 1499378607, title: "Blinding Lights", artist: "The Weeknd", secs: 200, explicit: false, art: "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e028863bc11d2aa12b54f5aeb36", rgb: [65, 59, 44], q: "Blinding Lights The Weeknd", yt: {id:"4NRXx6U8ABQ", channel:"TheWeekndVEVO"} },
  b4: { spotifyId: "69kOkLUCkxIZYexIgSG8rq", itunes: 617154366, title: "Get Lucky", artist: "Daft Punk, Pharrell Williams", secs: 370, explicit: false, art: "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e029b9b36b0e22870b9f542d937", rgb: [39, 40, 40], q: "Get Lucky Daft Punk" },
  c1: { spotifyId: "6JV2JOEocMgcZxYSZelKcc", itunes: 1154239184, title: "Can't Stop the Feeling!", artist: "Justin Timberlake", secs: 238, explicit: false, art: "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e02ef37416970812293c08e8a78", rgb: [231, 206, 194], q: "Can't Stop the Feeling! Justin Timberlake", yt: {id:"ru0K8uYEZWw", channel:"justintimberlakeVEVO"} },
  c2: { spotifyId: "0TwBtDAWpkpM3srywFVOV5", itunes: 201274644, title: "Crazy in Love", artist: "Beyonc\u00e9, JAY-Z", secs: 236, explicit: false, art: "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e02a9fd4a0405945cd51e8de130", rgb: [132, 129, 132], q: "Crazy in Love Beyonc\u00e9", yt: {id:"ViwtNLUqkMY", channel:"Beyonc\u00e9VEVO"} },
  c3: { spotifyId: "2tUBqZG2AbRi7Q0BIrVrEj", itunes: 1334780224, title: "I Wanna Dance with Somebody (Who Loves Me)", artist: "Whitney Houston", secs: 293, explicit: false, art: "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e02a520a167a62d5548cdb53101", rgb: [170, 143, 153], q: "I Wanna Dance with Somebody (Who Loves Me) Whitney Houston", yt: {id:"eH3giaIzONA", channel:"whitneyhoustonVEVO"} },
  d1: { spotifyId: "2xLMifQCjDGFmkHkpNLD9h", itunes: 1421658123, title: "Sicko Mode", artist: "Travis Scott", secs: 313, explicit: true, art: "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02daec894c14c0ca42d76eeb32", rgb: [146, 137, 121], q: "Sicko Mode Travis Scott", yt: {id:"6ONRf7h3Mdk", channel:"TravisScottVEVO"} },
  d2: { spotifyId: "7KXjTSCq5nL1LoYtL7XAwS", itunes: 1440882165, title: "HUMBLE.", artist: "Kendrick Lamar", secs: 177, explicit: true, art: "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e028b52c6b9bc4e43d873869699", rgb: [148, 113, 124], q: "HUMBLE. Kendrick Lamar", yt: {id:"tvTRZJ-4EyI", channel:"KendrickLamarVEVO"} },
};
/** Artist photos (Spotify CDN, from the artist embed pages) for the round images on the music profile. */
export const ARTIST_IMG: Record<string, string> = {
  "The Killers": "https://image-cdn-fa.spotifycdn.com/image/ab67616100005174207b21f3ed0ee96adce3166a",
  "ABBA": "https://image-cdn-fa.spotifycdn.com/image/ab67616100005174144d2bd5d672fcb0f38be00b",
  "Earth, Wind & Fire": "https://image-cdn-ak.spotifycdn.com/image/ab676161000051749722e16a886767adf1178f92",
  "WALK THE MOON": "https://image-cdn-ak.spotifycdn.com/image/ab67616100005174ab9610e36fae856c0fd9b46b",
  "Queen": "https://image-cdn-ak.spotifycdn.com/image/ab6761610000517473e4d22612ac8d944b5789b4",
  "Mark Ronson": "https://image-cdn-fa.spotifycdn.com/image/ab67616100005174105cc9628c315b29d299fbb4",
  "Bruno Mars": "https://image-cdn-fa.spotifycdn.com/image/ab67616100005174c7688aad1bf03986934d7e26",
  "Dua Lipa": "https://image-cdn-fa.spotifycdn.com/image/ab676161000051740c68f6c95232e716f0abee8d",
  "DaBaby": "https://image-cdn-fa.spotifycdn.com/image/ab676161000051743552638b88297e6ec45a3934",
  "The Weeknd": "https://image-cdn-ak.spotifycdn.com/image/ab6761610000517489d3ba07127dd8c954bcb70f",
  "Daft Punk": "https://image-cdn-fa.spotifycdn.com/image/ab67616100005174d3aa7cc0e419b6c459b08e8e",
  "Pharrell Williams": "https://image-cdn-fa.spotifycdn.com/image/ab67616100005174f0789cd783c20985ec3deb4e",
  "Nile Rodgers": "https://image-cdn-ak.spotifycdn.com/image/ab67616100005174ede7b4f5a5316f0cf586ec7e",
  "Justin Timberlake": "https://image-cdn-fa.spotifycdn.com/image/ab676161000051747a5cfe2597665a3d160e805e",
  "Beyonc\u00e9": "https://image-cdn-fa.spotifycdn.com/image/ab676161000051747eaa373538359164b843f7c0",
  "JAY-Z": "https://image-cdn-fa.spotifycdn.com/image/ab6761610000517473de139b5475bf01f2bff759",
  "Whitney Houston": "https://image-cdn-fa.spotifycdn.com/image/ab67616100005174cd9f60ab57585bf3b77ecc51",
  "Travis Scott": "https://image-cdn-fa.spotifycdn.com/image/ab6761610000517419c2790744c792d05570bb71",
  "Kendrick Lamar": "https://image-cdn-ak.spotifycdn.com/image/ab6761610000517439ba6dcd4355c03de0b50918",
};
