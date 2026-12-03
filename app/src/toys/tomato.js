'use strict';

// 番茄侧躺时蒂向上倾斜 32 度，贴着桌面的一侧稍平。
function shapeTomato(x, y, z) {
  const angle = Math.atan2(z, x);
  const radius = 0.93 * (1 + 0.03 * Math.cos(5 * angle) * (1 - y*y));
  const height = (y >= 0 ? 0.8*y : 0.66*y) - 0.09*Math.exp(-(1-y)/0.035) + 0.05*Math.exp(-(1+y)/0.05);
  const tilt = 32 * Math.PI / 180;
  const depth = height*Math.sin(tilt) + z*radius*Math.cos(tilt);
  return [x*radius, height*Math.cos(tilt) - z*radius*Math.sin(tilt), depth < -0.72 ? -0.72 + (depth+0.72)*0.35 : depth];
}

// 小番茄：亮红的脆皮，上面一个五片尖叶的绿蒂
function drawTomato(g,W,H){
  const gr=g.createLinearGradient(0,0,0,H);gr.addColorStop(0,'#B92224');gr.addColorStop(0.35,'#DE3B2C');gr.addColorStop(0.7,'#E5492F');gr.addColorStop(1,'#CF3029');
  g.fillStyle=gr;g.fillRect(0,0,W,H);
  for(let k=0;k<6;k++){const x=k/5*W,lg=g.createLinearGradient(x-90,0,x+90,0);   // 瓣和瓣之间亮一点
    lg.addColorStop(0,'rgba(255,150,100,0)');lg.addColorStop(0.5,'rgba(255,150,100,0.16)');lg.addColorStop(1,'rgba(255,150,100,0)');g.fillStyle=lg;g.fillRect(x-90,0,180,H);}
  g.fillStyle='#3F8B3B';g.beginPath();g.moveTo(0,0);
  for(let px=0;px<=W;px+=4){const fr=(px/W*5)%1,t=Math.abs(fr-0.5)*2;g.lineTo(px,40+230*Math.pow(1-t,2.4));}
  g.lineTo(W,0);g.closePath();g.fill();
  g.fillStyle='#2E6A2B';g.fillRect(0,0,W,26);
}
