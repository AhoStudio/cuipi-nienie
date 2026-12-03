"""Lay out a review plate from two renders of the embedded GLB viewer."""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

from fonts import chinese_font


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('bag_render',type=Path)
    cli.add_argument('section_render',type=Path)
    args=cli.parse_args()
    bag=Image.open(args.bag_render).convert('RGB')
    cut=Image.open(args.section_render).convert('RGB')
    width,height=1680,1030
    board=Image.new('RGB',(width,height),'#f9f7f0')
    draw=ImageDraw.Draw(board)
    title=chinese_font('NotoSerifSC-VF.ttf',76)
    try: title.set_variation_by_axes([555])
    except (OSError,ValueError): pass
    heading=chinese_font('msyh.ttc',30)
    body=chinese_font('msyh.ttc',24)
    secondary=chinese_font('msyh.ttc',22)
    ink='#333b2f'; softer='#575f50'; rule='#c8c9b4'
    draw.text((57,39),'桂花酿',font=title,fill=ink,anchor='lt')
    draw.text((1620,82),'三维造型初稿',font=body,fill=softer,anchor='rm')
    draw.line((60,139,1620,139),fill=rule,width=2)
    draw.text((60,165),'整袋外观',font=heading,fill=ink,anchor='lt')
    draw.text((1039,165),'单颗剖面',font=heading,fill=ink,anchor='lt')
    def panel(image,area,crop):
        x,y,w,h=area
        full_w,full_h=image.size
        box=(round(full_w*crop[0]),round(full_h*crop[1]),round(full_w*crop[2]),round(full_h*crop[3]))
        im=ImageOps.fit(image.crop(box),(w,h),Image.Resampling.LANCZOS)
        board.paste(im,(x,y))
        draw.rectangle((x,y,x+w-1,y+h-1),outline='#dcddcf',width=1)
    panel(bag,(60,220,931,710),(.055,.007,.955,.995))
    panel(cut,(1039,220,581,425),(.152,.060,.878,.925))
    draw.text((60,959),'四颗圆子浸在浅金色的半透明胶体里，桂花有整朵，也有散瓣。',font=secondary,fill=softer,anchor='lt')
    def material_row(y,point,label,detail):
        # These two swatches sample the actual shell and cut face.
        sx,sy=point; sw,sh=cut.size
        box=(int((sx-.03)*sw),int((sy-.04)*sh),int((sx+.03)*sw),int((sy+.04)*sh))
        sample=ImageOps.fit(cut.crop(box),(67,67),Image.Resampling.LANCZOS)
        mask=Image.new('L',(67*3,67*3))
        ImageDraw.Draw(mask).ellipse((2,2,198,198),fill=255)
        mask=mask.resize((67,67),Image.Resampling.LANCZOS)
        board.paste(sample,(1040,y+5),mask)
        draw.ellipse((1040,y+5,1106,y+71),outline='#c9c7b3',width=1)
        draw.text((1132,y),label,font=heading,fill=ink,anchor='lt')
        draw.text((1132,y+51),detail,font=secondary,fill=softer,anchor='lt')
    material_row(690,(.303,.42),'薄脆外壳','米白色，壳厚约 0.8 毫米。')
    draw.line((1040,802,1620,802),fill=rule)
    material_row(839,(.545,.46),'软黏土芯','暖米色，哑光切面上带有细小揉痕。')
    dest=Path(__file__).resolve().parent.parent/'review-plate.png'
    board.save(dest,optimize=True)
    print(f'{width} x {height} review plate')


if __name__=='__main__':
    main()
