import struct,zlib,os
os.makedirs('public/icons',exist_ok=True)
def chunk(t,d): return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
def png(size,path):
    rows=[]
    for y in range(size):
        row=bytearray([0])
        for x in range(size):
            # sfondo azzurro, lettera M stilizzata bianca con tre barre
            m=(size*.28<x<size*.38 and size*.28<y<size*.72) or (size*.62<x<size*.72 and size*.28<y<size*.72) or (size*.42<x<size*.58 and size*.28<y<size*.48)
            row+=bytes((255,255,255) if m else (0,122,255))
        rows.append(bytes(row))
    data=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(rows)))+chunk(b'IEND',b'')
    open(path,'wb').write(data)
for s in (192,512): png(s,f'public/icons/icon-{s}.png')
