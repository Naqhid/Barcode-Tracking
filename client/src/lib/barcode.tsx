/** Code 39 barcode (scannable) rendered as SVG. */
const C39: Record<string, string> = {"0":"nnnwwnwnn","1":"wnnwnnnnw","2":"nnwwnnnnw","3":"wnwwnnnnn","4":"nnnwwnnnw","5":"wnnwwnnnn","6":"nnwwwnnnn","7":"nnnwnnwnw","8":"wnnwnnwnn","9":"nnwwnnwnn","A":"wnnnnwnnw","B":"nnwnnwnnw","C":"wnwnnwnnn","D":"nnnnwwnnw","E":"wnnnwwnnn","F":"nnwnwwnnn","G":"nnnnnwwnw","H":"wnnnnwwnn","I":"nnwnnwwnn","J":"nnnnwwwnn","K":"wnnnnnnww","L":"nnwnnnnww","M":"wnwnnnnwn","N":"nnnnwnnww","O":"wnnnwnnwn","P":"nnwnwnnwn","Q":"nnnnnnwww","R":"wnnnnnwwn","S":"nnwnnnwwn","T":"nnnnwnwwn","U":"wwnnnnnnw","V":"nwwnnnnnw","W":"wwwnnnnnn","X":"nwnnwnnnw","Y":"wwnnwnnnn","Z":"nwwnwnnnn","-":"nwnnnnwnw",".":"wwnnnnwnn"," ":"nwwnnnwnn","*":"nwnnwnwnn","$":"nwnwnwnnn","/":"nwnwnnnwn","+":"nwnnnwnwn","%":"nnnwnwnwn"};

export function Code39({ text }: { text: string }) {
  const src = '*' + text.toUpperCase() + '*';
  let x = 0;
  const bars: JSX.Element[] = [];
  for (const ch of src) {
    const pat = C39[ch] || C39['-'];
    for (let i = 0; i < 9; i++) {
      const w = pat[i] === 'w' ? 3 : 1;
      if (i % 2 === 0) bars.push(<rect key={`${x}`} x={x} y={0} width={w} height={10} />);
      x += w;
    }
    x += 1;
  }
  return (
    <svg viewBox={`0 0 ${x} 10`} preserveAspectRatio="none" fill="#111" className="block h-full w-full">
      {bars}
    </svg>
  );
}
