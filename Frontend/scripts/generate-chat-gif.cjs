// Small, original animated sticker. No remote image service is needed by the demo.
const fs = require('node:fs');
const path = require('node:path');
const width = 160, height = 100;
const colors = ['232428', '5865f2', 'ffffff', 'f0b232', 'a694f5', '23a55a', 'f3a3b4', '383a40', '4752c4', 'b5bac1', '80848e', '111214', 'dbdee1', '7dc5da', '9ba5ff', 'ea9278'];
const word = value => [value & 255, value >> 8];
const bytes = [...Buffer.from('GIF89a'), ...word(width), ...word(height), 0xf3, 0, 0, ...colors.flatMap(hex => [...Buffer.from(hex, 'hex')]), 0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0];
const letters = { N: ['10001','11001','10101','10011','10001','10001','10001'], I: ['111','010','010','010','010','010','111'], C: ['0111','1000','1000','1000','1000','1000','0111'], E: ['1111','1000','1000','1110','1000','1000','1111'], '!': ['1','1','1','1','1','0','1'] };
for (let frame = 0; frame < 8; frame++) {
    const pixels = new Uint8Array(width * height);
    const rectangle = (x,y,w,h,color) => { for(let row=Math.max(0,y);row<Math.min(height,y+h);row++) for(let col=Math.max(0,x);col<Math.min(width,x+w);col++) pixels[row*width+col]=color; };
    rectangle(8, 8, 144, 84, 7); rectangle(12, 12, 136, 76, 1);
    for(let i=0;i<22;i++) { const x=(i*37+frame*(i%2?2:-2)+160)%160, y=(i*23+frame*7)%100; rectangle(x,y,3,5,3+i%4); }
    let x=24;
    for(const letter of 'NICE!') {
        const glyph=letters[letter];
        const y=36+Math.round(Math.sin((frame/8)*Math.PI*2)*3);
        glyph.forEach((row,r)=>[...row].forEach((pixel,c)=>{if(pixel==='1') rectangle(x+c*3,y+r*3,3,3,2);}));
        x+=(glyph[0].length+1)*3;
    }
    bytes.push(0x21,0xf9,4,4,12,0,0,0,0x2c,0,0,0,0,...word(width),...word(height),0,4);
    // Frequent clear codes keep the palette-index LZW stream at five bits.
    const codes=[];
    for(let start=0;start<pixels.length;start+=12) codes.push(16,...pixels.subarray(start,start+12));
    codes.push(17);
    const packed=[];let accumulator=0,bits=0;
    for(const code of codes) { accumulator|=code<<bits;bits+=5;while(bits>=8) {packed.push(accumulator&255);accumulator>>=8;bits-=8;} }
    if(bits) packed.push(accumulator&255);
    for(let start=0;start<packed.length;start+=255) {const chunk=packed.slice(start,start+255);bytes.push(chunk.length,...chunk);}
    bytes.push(0);
}
bytes.push(0x3b);
fs.writeFileSync(path.resolve(__dirname,'../assets/images/chat-celebrate.gif'),Buffer.from(bytes));
console.log('Generated local chat-celebrate.gif');
