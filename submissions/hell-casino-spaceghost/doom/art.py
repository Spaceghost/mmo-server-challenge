"""Original indexed flat and wall artwork for the native Doom map."""
import struct
GLYPHS = {
 'A':('01110','10001','11111','10001','10001'),'C':('01111','10000','10000','10000','01111'),
 'D':('11110','10001','10001','10001','11110'),'E':('11111','10000','11110','10000','11111'),
 'F':('11111','10000','11110','10000','10000'),'H':('10001','10001','11111','10001','10001'),
 'I':('11111','00100','00100','00100','11111'),'K':('10001','10010','11100','10010','10001'),
 'L':('10000','10000','10000','10000','11111'),'M':('10001','11011','10101','10001','10001'),
 'N':('10001','11001','10101','10011','10001'),'O':('01110','10001','10001','10001','01110'),
 'P':('11110','10001','11110','10000','10000'),'R':('11110','10001','11110','10010','10001'),
 'S':('01111','10000','01110','00001','11110'),'T':('11111','00100','00100','00100','00100'),
 'V':('10001','10001','10001','01010','00100'),' ':('00000',)*5,
}
def flat(key):
    pixels=bytearray()
    for y in range(64):
        for x in range(64):
            grain=(x*29+y*71+x*y*3)%7
            if key=='HCPLANK':
                color=15 if y%16==0 or (x+y//16*19)%64==0 else (73 if grain==0 else 74 if grain<4 else 75)
            elif key=='HCBRASS':color=64+(grain%4)
            else:color=(122 if key=='HCFELT' else 178)+(grain%3)
            pixels.append(color)
    return pixels

def panel(label,field):
    w,h=128,128
    pixels=bytearray(w*h)
    for y in range(h):
        for x in range(w):
            color=73 + ((x//4 + (x*y//211))%5)
            if x in (0,1,125,126) or y in (0,1,94,95,124):color=64
            if 14<=x<114 and 16<=y<54:
                color=57 if x in (14,113) or y in (16,53) else field
            if 18<=x<110 and 60<=y<87:
                color=15 if x in (18,109) or y in (60,86) else 76+(x//12%2)
            if y>96 and x%32 in (0,1):color=15
            pixels[y*w+x]=color
    lines=label.split('|')
    for row,line in enumerate(lines):
        start=(w-(len(line)*6-1)*2)//2;top=23+row*15 if len(lines)>1 else 30
        for i,ch in enumerate(line):
            for yy,bits in enumerate(GLYPHS[ch]):
                for xx,bit in enumerate(bits):
                    if bit=='1':
                        for j in range(2):
                            k=(top+yy*2+j)*w+start+i*12+xx*2;pixels[k:k+2]=bytes([52,52])
    # Classic Doom picture columns, each with one opaque post and a terminator.
    data=bytearray(8+4*w);struct.pack_into('<hhhh',data,0,w,h,0,0)
    for x in range(w):
        struct.pack_into('<I',data,8+x*4,len(data));data.extend((0,h,0))
        data.extend(pixels[y*w+x] for y in range(h));data.extend((0,255))
    return bytes(data)

def wall_lumps():
    # These are names of stock Doom II picture slots, not images from the IWAD.
    # Replacing the four individual patches leaves the IWAD's PNAMES table intact.
    slots=['WALL52_1','WALL53_1','WALL54_1','WALL55_1']
    designs=[('HELL|CASINO',125),('HOLD EM|KEEP',123),('FIVE CARD|FRONT',182),('MIRROR',155)]
    return [('P_START',b'')]+[(slot,panel(*design)) for slot,design in zip(slots,designs)]+[('P_END',b'')]
