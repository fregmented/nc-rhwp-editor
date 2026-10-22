import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const output='artifacts/review-fixes/fonts'
mkdirSync(output,{recursive:true})
const family='Audit Local ExtraLight'
const utf16be=text=>{const b=Buffer.from(text,'utf16le');b.swap16();return b}
const checksum=bytes=>{let sum=0;for(let i=0;i<bytes.length;i+=4){let word=0;for(let j=0;j<4;j++)word=(word*256+(bytes[i+j]??0))>>>0;sum=(sum+word)>>>0}return sum}
function renamed(source, weight, italic = false) {
  const count=source.readUInt16BE(4), tables=[]
  for(let i=0;i<count;i++){
    const at=12+16*i,tag=source.subarray(at,at+4).toString()
    const start=source.readUInt32BE(at+8),length=source.readUInt32BE(at+12)
    tables.push({tag,bytes:Buffer.from(source.subarray(start,start+length))})
  }
  const records=[[1,family],[2,'Regular'],[4,family],[6,'AuditLocalExtraLight'],[16,family],[17,'Regular']]
  const strings=records.map(([,name])=>utf16be(name)),name=Buffer.alloc(6+records.length*12)
  name.writeUInt16BE(records.length,2);name.writeUInt16BE(name.length,4)
  let stringOffset=0
  records.forEach(([id],i)=>{const at=6+i*12;name.writeUInt16BE(3,at);name.writeUInt16BE(1,at+2);name.writeUInt16BE(0x409,at+4);name.writeUInt16BE(id,at+6);name.writeUInt16BE(strings[i].length,at+8);name.writeUInt16BE(stringOffset,at+10);stringOffset+=strings[i].length})
  tables.find(t=>t.tag==='name').bytes=Buffer.concat([name,...strings])
  tables.find(t=>t.tag==='OS/2').bytes.writeUInt16BE(weight,4)
  tables.find(t=>t.tag==='OS/2').bytes.writeUInt16BE(italic ? 1 : 64,62)
  tables.find(t=>t.tag==='head').bytes.writeUInt32BE(0,8)
  const directory=Buffer.from(source.subarray(0,12+count*16)),parts=[directory]
  let offset=directory.length,headOffset
  for(let i=0;i<count;i++){
    const table=tables[i],at=12+i*16,pad=(4-offset%4)%4
    if(pad){parts.push(Buffer.alloc(pad));offset+=pad}
    directory.writeUInt32BE(checksum(table.bytes),at+4);directory.writeUInt32BE(offset,at+8);directory.writeUInt32BE(table.bytes.length,at+12)
    if(table.tag==='head')headOffset=offset
    parts.push(table.bytes);offset+=table.bytes.length
  }
  const bytes=Buffer.concat(parts);bytes.writeUInt32BE((0xb1b0afba-checksum(bytes))>>>0,headOffset+8)
  return bytes
}
const source=readFileSync('.upstream/build-source/ttfs/opensource/NotoSansKR-ExtraLight.ttf')
writeFileSync(`${output}/audit-extralight-200.ttf`,renamed(source,200))
writeFileSync(`${output}/audit-extralight-400.ttf`,renamed(source,400))
for (const weight of [200,300,500,900]) for (const italic of [false,true]) writeFileSync(`${output}/face-${weight}-${italic}.ttf`,renamed(source,weight,italic))
// Bounded adversarial metadata: duplicate overlapping name records. The file is
// intentionally not a valid full font; metadata parsing runs before FontFace.
const recordCount=256,stringLength=32768,recordsEnd=6+recordCount*12
const name=Buffer.alloc(recordsEnd+stringLength)
name.writeUInt16BE(recordCount,2);name.writeUInt16BE(recordsEnd,4)
for(let i=0;i<recordCount;i++){const at=6+12*i;name.writeUInt16BE(3,at);name.writeUInt16BE(1,at+2);name.writeUInt16BE(0x409,at+4);name.writeUInt16BE(1,at+6);name.writeUInt16BE(stringLength,at+8)}
for(let at=recordsEnd;at<name.length;at+=2)name.writeUInt16BE(0x0041,at)
const header=Buffer.alloc(28);header.writeUInt32BE(0x00010000);header.writeUInt16BE(1,4);header.write('name',12);header.writeUInt32BE(28,20);header.writeUInt32BE(name.length,24)
writeFileSync(`${output}/audit-name-amplification.ttf`,Buffer.concat([header,name]))
writeFileSync(`${output}/font-fixture-metadata.json`,JSON.stringify({family,source:'.upstream/build-source/ttfs/opensource/NotoSansKR-ExtraLight.ttf',sourceLicense:'OFL-1.1, synthetic renamed test derivative',boundedMetadata:{fileBytes:header.length+name.length,records:recordCount,decodedCodeUnits:recordCount*stringLength/2,maxLegalRecords:65535}},null,2))
console.log('Generated synthetic renamed font controls and bounded metadata fixture; upstream font unchanged.')
