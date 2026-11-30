// World coordinates use east as +X and south as +Z. Each row is a city street.
export const spacing = 22;
const catalogue = [
 [1,'circus','马戏场'],[2,'drama_centre','戏剧中心'],[3,'tennis_courts','网球场'],[4,'fencing_hall','击剑馆'],
 [5,'boxing_arena','拳击馆'],[6,'fitness_gym','健身房'],[7,'grand_hotel','大酒店'],[8,'avant_garde_bar','先锋酒吧'],
 [9,'japanese_restaurant','日式料理店'],[10,'chongqing_hotpot','重庆火锅店'],[11,'cantonese_restaurant','粤菜馆'],
 [12,'stock_exchange','证券交易所'],[13,'bank','银行'],[14,'hospital','医院'],[15,'multi_use_stadium','综合体育场'],
 [16,'shopping_mall','购物中心'],[17,'installation_art_park','装置艺术公园'],[18,'artificial_beach','人工海滩'],
 [19,'mid_size_zoo','动物园'],[20,'planetarium','天文馆'],[21,'ski_resort','滑雪场'],[22,'ice_skating_rink','溜冰场'],
 [23,'bullring','斗牛场'],[24,'snack_street','小吃街']
];
export const blocks = [[1,19,20,17,18,21],[2,7,8,16,15,22],[24,9,10,11,3,4],[14,12,13,6,5,23]];
export const places=blocks.flatMap((row,r)=>row.map((id,c)=>{
 const [,key,name]=catalogue[id-1];
 return {id,name,key,row:r,col:c,x:(c-2.5)*spacing,z:(r-1.5)*spacing,src:'assets/'+String(id).padStart(2,'0')+'_'+key+'.glb'};
}));
export const byId=new Map(places.map(p=>[p.id,p]));
export const desk=p=>({x:p.x,z:p.z+8.45});
export const sequence=[7,2,20,17];
export const entries=[
 {task:'查看酒店门廊的寄存簿',action:'翻看寄存簿',title:'夹在书页里的半张票',text:'佐罗走出酒店才发觉，腰间的佩剑不见了。寄存簿里夹着他今晚的戏票。背面有他自己的铅笔字：“散场后去侧台取剑。”',note:'戏票背面写着：散场后，去戏剧中心的侧台。'},
 {task:'去戏剧中心，点亮侧台灯',action:'点亮侧台灯',title:'被暗场藏住的拓印',text:'侧台灯亮了，纸上浮出盘绕的护手花纹。道具员在拓印旁写着：“散场清点时多出这一件。已随午夜展的道具箱送到天文馆，请认领。”',note:'侧台的拓印带有天文馆展品交接章。'},
 {task:'去天文馆，校准午夜星盘',action:'查看星盘',title:'给午夜的星图对时',text:'展品运送路线藏在星盘底下。把金色指针对准顶端的月牙，查看午夜的交接记录。',note:'午夜交接记录：花纹佩剑，装置艺术公园，西侧展柜。'},
 {task:'在装置艺术公园找回佩剑',action:'打开展柜',title:'失而复得',text:'月光落在护手的镂空花纹上。佐罗认出了它。展签写着“散场拾获”。他用手记上的拓印认领了佩剑。',note:'找到了。那把随道具箱辗转了半座城的佩剑，终于回到佐罗身边。'}
];
export const sideStops=new Map([
 [8,{action:'试听午夜唱片',title:'打烊后的唱片',text:'你按下门边试听机，四个低音穿过空街。',type:'music'}],
 [24,{action:'点亮街边灯串',title:'灯下的小吃街',text:'一排暖灯依次亮起，摊车的轮廓从夜色里浮出来。',type:'lights'}],
 [18,{action:'在海边停一会儿',title:'夜潮',text:'走到人工海滩的尽头。远处的路灯倒映在水面，潮声一阵阵涌来。',type:'surf'}]
]);
