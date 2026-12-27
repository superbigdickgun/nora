const express=require("express"),http=require("http"),path=require("path");
const {Server}=require("socket.io");
const app=express(),server=http.createServer(app),io=new Server(server);
app.use(express.static(path.join(__dirname,"public")));
app.get("/health",(_,r)=>r.json({ok:true}));
const rooms=new Map();
const fish=[
 {id:"roach",name:"Плотва",value:12,diff:1,weight:"мелкая",desc:"Суетливая мелочь"},
 {id:"perch",name:"Окунь",value:22,diff:1.2,weight:"мелкая",desc:"Колючий и злой"},
 {id:"bream",name:"Лещ",value:38,diff:1.4,weight:"средняя",desc:"Упрямо ложится на дно"},
 {id:"pike",name:"Щука",value:65,diff:1.8,weight:"крупная",desc:"Резкие броски в сторону"},
 {id:"catfish",name:"Сом",value:95,diff:2,weight:"крупная",desc:"Тянет в коряги"},
 {id:"eel",name:"Угорь",value:80,diff:2.1,weight:"средняя",desc:"Извивается и ослабляет леску"},
 {id:"cray",name:"Речной рак",value:34,diff:1.3,weight:"мелкая",desc:"Цепляется за камни"},
 {id:"lamprey",name:"Минога",value:115,diff:2.4,weight:"редкая",desc:"Присасывается к руке"},
 {id:"drowned",name:"Утопленник",value:190,diff:2.8,weight:"аномалия",desc:"Не должен быть живым"},
 {id:"mother",name:"Малёк Матери",value:320,diff:3.3,weight:"реликт",desc:"Зовёт что-то из глубины"}
];
const gear={
 hand:[{id:"grip",name:"Клешня",cost:0,desc:"+стабильность хватки"},{id:"hook",name:"Крюк",cost:90,desc:"+сила рывка, сложнее удержать"},{id:"suction",name:"Присоска",cost:140,desc:"меньше срывов"},{id:"magnet",name:"Магнит",cost:180,desc:"шанс металлолома"}],
 forearm:[{id:"steel",name:"Стальная манжета",cost:0,desc:"базовая защита"},{id:"spikes",name:"Шипы",cost:120,desc:"отпугивают мелких тварей"},{id:"coil",name:"Катушка",cost:190,desc:"короткий импульс против аномалий"}],
 wrist:[{id:"lamp",name:"Фонарь",cost:0,desc:"видит опасные зоны"},{id:"knife",name:"Нож",cost:110,desc:"разрезать захват"},{id:"sensor",name:"Эхолот",cost:160,desc:"показывает поведение добычи"}],
 bait:[{id:"bread",name:"Хлеб",cost:0,desc:"обычная рыба"},{id:"blood",name:"Кровавая приманка",cost:35,desc:"+ценная добыча, +опасность"},{id:"glow",name:"Светляк",cost:55,desc:"ночной улов"},{id:"bonebait",name:"Костяная наживка",cost:80,desc:"аномалии и реликты"}]
};
function initial(code){return {code,players:{},bank:160,day:1,night:false,weather:"Туман",phase:"base",message:"Мотор заглох у старой коряги. Река ждёт.",catches:{},hauls:[],materials:{scale:0,bone:0,scrap:0,essence:0},buildings:{rack:0,smoke:0,net:0,lab:0},tech:{grip:0,line:0,scanner:0},baitStock:4,upgrades:{hand:"grip",forearm:"steel",wrist:"lamp",bait:"bread"},runs:0,log:[],unlocked:1};}
function pub(r){return {code:r.code,players:Object.values(r.players),bank:r.bank,day:r.day,night:r.night,weather:r.weather,phase:r.phase,message:r.message,catches:Object.entries(r.catches).map(([owner,c])=>({...c,owner,ownerName:r.players[owner]?.name||"Напарник"})),hauls:r.hauls.slice(-8),materials:r.materials,buildings:r.buildings,tech:r.tech,baitStock:r.baitStock,upgrades:r.upgrades,runs:r.runs,unlocked:r.unlocked,fish:fish.map(({id,name,value,desc})=>({id,name,value,desc})),gear,fishCount:fish.length};}
function emit(r){io.to(r.code).emit("state",pub(r));}
function msg(r,m){r.message=m;r.log.push(m);emit(r);}
function playerRoom(s){return rooms.get(s.data.room);}
function randFish(r){let pool=fish.slice(0,7);if(r.day>=2)pool=fish.slice(0,9);if(r.day>=4)pool=fish;let bait=r.upgrades.bait;if(bait==="bonebait")pool=pool.filter(x=>["drowned","mother","lamprey","catfish","pike"].includes(x.id));else if(bait==="blood")pool=pool.filter(x=>x.value>=38);else if(bait==="glow"&&r.night)pool=pool.filter(x=>x.value>=22);let roll=Math.random();if(bait==="bonebait"&&roll>.72)return fish[9];if(bait==="blood"&&roll>.8)return fish[8];if(bait==="glow"&&r.night&&roll>.82)return fish[7];return pool[Math.floor(Math.random()*pool.length)]||fish[0];}
function gearBonus(r){return {grip:r.upgrades.hand==="grip"?12:r.upgrades.hand==="suction"?18:0,hook:r.upgrades.hand==="hook"?20:0,steel:r.upgrades.forearm==="spikes"?5:0};}
io.on("connection",s=>{
 s.on("join",({code,name})=>{code=String(code||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6);if(code.length<4)return s.emit("errorMsg","Код комнаты — минимум 4 символа.");let r=rooms.get(code);if(!r){r=initial(code);rooms.set(code,r);}if(Object.keys(r.players).length>=2&&!r.players[s.id])return s.emit("errorMsg","В комнате уже два игрока.");r.players[s.id]={id:s.id,name:String(name||"Нудлер").slice(0,16),hp:100,alive:true,catching:false,role:"Нудлер"};s.join(code);s.data.room=code;s.emit("joined",{code});msg(r,`${r.players[s.id].name} прибыл на базу.`);});
 s.on("act",({type,data={}})=>{const r=playerRoom(s),p=r&&r.players[s.id];if(!r||!p)return;
 const needBase=()=>r.phase==="base";
 if(type==="fish"&&needBase()){
  if(r.catches[s.id])return;
  if(r.baitStock<=0&&r.buildings.lab<1)return msg(r,"Приманка закончилась. Купите наживку или постройте лабораторию.");
  if(r.baitStock>0)r.baitStock--;
  const f=randFish(r),bonus=gearBonus(r),diff=f.diff+(r.night?.25:0)+(r.weather==="Шторм"?.35:0);
  r.catches[s.id]={fish:f,progress:0,tension:28,stamina:100,zone:Math.floor(Math.random()*3),phase:"fight",danger:0,bonus};
  p.catching=true;msg(r,`${p.name}: поклёвка! На крючке ${f.name}. Управляй натяжением — не дай леске лопнуть!`);
 }
 if(type==="reel"&&r.catches[s.id]){
  let c=r.catches[s.id],dir=data.dir;
  if(dir==="pull"){c.progress+=8+bonusLine(r);c.tension+=12;c.stamina-=7;}
  if(dir==="ease"){c.progress+=2;c.tension-=18;c.stamina+=5;}
  if(dir==="left"||dir==="right"){c.tension-=4;c.progress+=3;c.zone=(c.zone+(dir==="left"?2:1))%3;c.stamina-=2;}
  if(dir==="burst"){if(c.stamina>=25){c.progress+=22;c.tension+=24;c.stamina-=25;}else c.tension+=8;}
  if(c.fish.id==="eel"&&dir==="pull")c.progress=Math.max(0,c.progress-3);
  if(c.fish.id==="catfish"&&c.tension>75)c.progress=Math.max(0,c.progress-5);
  c.tension=Math.max(0,Math.min(110,c.tension));c.stamina=Math.max(0,Math.min(100,c.stamina));
  if(c.tension>=100){p.catching=false;delete r.catches[s.id];msg(r,`${c.fish.name} сорвался! Леска не выдержала.`);}
  else if(c.progress>=100){let value=Math.round(c.fish.value*(r.night?1.35:1)*(1+r.tech.line*.08));r.bank+=value;r.hauls.push({name:c.fish.name,value,by:p.name});r.materials.scale+=Math.random()<.45?1:0;if(c.fish.id==="drowned"||c.fish.id==="mother")r.materials.essence++;if(c.fish.id==="pike"||c.fish.id==="catfish")r.materials.bone++;if(r.upgrades.hand==="magnet"&&Math.random()<.4)r.materials.scrap++;p.catching=false;delete r.catches[s.id];r.runs++;if(r.runs%4===0){r.day++;r.night=!r.night;r.weather=["Туман","Морось","Шторм"][Math.floor(Math.random()*3)];}msg(r,`ПОЙМАНО: ${c.fish.name}! В общий банк +$${value}.`);}
  else emit(r);
 }
 if(type==="rescue"&&Object.entries(r.catches).some(([owner])=>owner!==s.id)){let [target,c]=Object.entries(r.catches).find(([owner])=>owner!==s.id);c.tension=Math.max(0,c.tension-28);c.progress=Math.min(100,c.progress+9);c.stamina=Math.min(100,c.stamina+18);msg(r,`${p.name} помог вытащить добычу! Натяжение сброшено.`);}
 if(type==="escape"&&r.catches[s.id]){delete r.catches[s.id];p.catching=false;p.hp=Math.max(0,p.hp-8);msg(r,`${p.name} бросил добычу и вырвался. -8 здоровья.`);}
 if(type==="buyBait"&&needBase()){let cost=45;if(r.bank>=cost){r.bank-=cost;r.baitStock+=5;msg(r,"Закуплено 5 порций приманки.");}else msg(r,"В общем банке недостаточно денег.");}
 if(type==="upgrade"&&needBase()){let slot=data.slot,id=data.id,item=(gear[slot]||[]).find(x=>x.id===id);if(!item)return;if(r.upgrades[slot]===id)return msg(r,"Этот модуль уже установлен.");if(r.bank<item.cost)return msg(r,"Не хватает денег в общем банке.");r.bank-=item.cost;r.upgrades[slot]=id;msg(r,`Установлено: ${item.name}. Конфигурация руки обновлена.`);}
 if(type==="build"&&needBase()){let id=data.id,costs={rack:180,smoke:260,net:420,lab:340};if(!costs[id])return;let cost=costs[id];if(r.buildings[id]>= (id==="rack"?3:1))return msg(r,"Это сооружение уже улучшено до максимума.");if(r.bank<cost)return msg(r,`Нужно $${cost} в общем банке.`);r.bank-=cost;r.buildings[id]++;if(id==="rack")r.bank+=0;msg(r,({rack:"Построена сушильная стойка: +10% к продаже материалов.",smoke:"Коптильня готова: каждый четвёртый улов приносит бонус.",net:"Автоматическая сеть установлена: периодически приносит мелкий улов.",lab:"Лаборатория приманок открыта: можно ловить без расхода наживки."})[id]);}
 if(type==="tech"&&needBase()){let id=data.id,cost={grip:220,line:260,scanner:300}[id],max={grip:3,line:3,scanner:1}[id];if(r.tech[id]>=max)return msg(r,"Технология уже изучена полностью.");if(r.bank<cost)return msg(r,`Исследование стоит $${cost}.`);r.bank-=cost;r.tech[id]++;msg(r,`Технология улучшена: ${id}.`);}
 if(type==="sell"&&needBase()){let val=Math.round((r.materials.scale*8+r.materials.bone*18+r.materials.scrap*22+r.materials.essence*55)*(1+r.buildings.rack*.1));if(!val)return msg(r,"Пока нечего перерабатывать.");r.bank+=val;r.materials={scale:0,bone:0,scrap:0,essence:0};msg(r,`Материалы переработаны. Общий банк +$${val}.`);}
 if(type==="sleep"&&needBase()){r.day++;r.night=!r.night;r.weather=["Туман","Морось","Шторм"][Math.floor(Math.random()*3)];msg(r,`Время сменилось: ${r.night?"ночь":"день"} ${r.day}. Погода: ${r.weather}.`);}
 emit(r);
 });
 s.on("disconnect",()=>{let r=playerRoom(s);if(!r)return;delete r.players[s.id];if(!Object.keys(r.players).length)rooms.delete(r.code);else msg(r,"Напарник отключился. Комната останется открытой, пока кто-то здесь.");});
});
function bonusLine(r){return r.tech.line*2;}
setInterval(()=>{for(const r of rooms.values()){if(r.buildings.net>0&&r.phase==="base"&&Math.random()<.12){let v=8+r.buildings.net*6;r.bank+=v;r.log.push(`Автосеть принесла мелкую рыбу: +$${v}.`);emit(r);}if(r.buildings.smoke>0&&r.runs>0&&r.runs%4===0&&r._smokeRun!==r.runs){r._smokeRun=r.runs;r.bank+=30*r.buildings.smoke;msg(r,"Коптильня переработала улов: бонус к общему банку.");}}},15000);
server.listen(process.env.PORT||3000,()=>console.log("NORA rework running"));
