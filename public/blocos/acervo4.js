/* blocos de 22/12: costuras, capitonê, estampas e detalhes de cada peça */
{const g=Math.PI/180,R1=v=>Math.round(v*10)/10,esp=e=>[{tipo:'espelho',eixo:e||'x'}],
M=(id,nome,cor,ac,tx,op)=>({id,nome,cor,acabamento:ac||'fosco',textura:'nenhuma',...(tx?{tx}:{}),...(op?{opacidade:op}:{})}),
mad=(cor2,o)=>({tipo:'madeira',cor2,w:300,h:900,aneis:14,...o}),
P=(nome,grupo,mat,tipo,o)=>({nome,grupo,mat,tipo,...o}),
B=(nome,categoria,descricao,fotos,vistas,materiais,pecas)=>Exemplos.push({nome,categoria,descricao,fotos:fotos.map(f=>'ref/'+f+'.jpg'),vistas,materiais,pecas}),
anel=(rx,ry,z,n=24)=>[...Array(n).keys()].map(i=>[R1(rx*Math.cos(i*360/n*g)),R1(ry*Math.sin(i*360/n*g)),z]),
V=(az,el,c,p=3.4)=>({az,el,p,c});

B('Poltrona bouclé com laterais de nogueira','Poltronas','Manta grossa de bouclé dobrada sobre duas laterais largas de nogueira, encosto em faixa larga que desce até o chão e assento redondo e cheio',['s01'],[V(-36,11,[.07,.16,.9,.92])],
[M('bo','Bouclé creme','#DDD0B5','fosco',{tipo:'boucle',cor2:'#B9A886',w:110,h:110,contraste:.6}),M('no','Nogueira','#6A3D22','acetinado',mad('#3E200F'))],
[P('Lateral larga de nogueira','Estrutura','no','placa',{plano:'YZ',h:48,borda:12,pontos:[[-405,0,6],[85,0,6],[85,385,30],[345,385,4],[345,455,4],[85,455,20],[60,525,40],[-405,525,60]],pos:[-398,0,0],repetir:esp()}),
P('Braço orgânico dobrado sobre a lateral','Braços','bo','concha',{espessura:104,macia:true,grade:[[-290,1],[-180,1],[-60,1],[60,1],[180,1]].map(([y,k],n)=>{const t=n/4,zb=292+70*Math.pow(t,1.5),zt=556-22*t,o=118-14*t;return[[-398-o*k,y,zt-(zt-zb)*k],[-398-(o+8)*k,y,zt-(zt-zb)*.56*k],[-398-(o-30)*k,y,zt-46*k],[-398+8,y,zt],[-398+72*k,y,zt-28*k],[-398+96*k,y,zt-80*k],[-398+92*k,y,zt-128*k]]}),repetir:esp()}),
P('Faixa do encosto até o chão','Encosto','bo','concha',{espessura:150,macia:true,grade:[268,330,390,446].map(y=>[[-470,y,0],[-470,y,250],[-464,y,420],[-430,y,540],[-340,y,598],[-160,y,606],[0,y,606],[160,y,606],[340,y,598],[430,y,540],[464,y,420],[470,y,250],[470,y,0]])}),
P('Rolo do encosto','Encosto','bo','caixa',{w:800,d:318,h:292,raio:120,borda:138,bojo:6,barriga:4,amassado:3,pos:[0,352,458]}),
P('Assento redondo e cheio','Assento','bo','caixa',{w:690,d:750,h:278,raio:118,borda:122,bojo:18,barriga:8,amassado:3,pos:[0,-92,184]})]);

B('Cadeira bordô com assento floral','Cadeiras','Aro estofado bordô que desce em pés, assento floral escuro com costura',['s02'],[V(-64,24,[.08,.25,.91,.82])],
[M('bd','Tecido bordô texturizado','#6B1A25','fosco',{tipo:'jacquard',cor2:'#4E0F18',w:70,h:70,contraste:.8}),M('fl','Floral escuro','#2B332E','fosco',{tipo:'jardim',cor2:'#96283A',w:430,h:430}),M('cs','Costura do assento','#3A2A26','fosco')],
[P('Aro que vira pé','Estrutura','bd','tubo',{secao:[130,175],raioSecao:36,caminho:[[-245,-235,0],[-245,-235,700,105],[-245,255,700,235],[245,255,700,235],[245,-235,700,105],[245,-235,0]]}),
P('Pé traseiro','Estrutura','bd','caixa',{w:128,d:128,h:630,raio:40,borda:14,pos:[-180,190,0],rot:[0,0,45],repetir:esp()}),
P('Assento floral','Assento','fl','caixa',{w:500,d:540,h:150,raio:62,borda:24,bojo:13,barriga:6,amassado:3,pos:[0,-20,325]}),
P('Costura do assento','Assento','cs','costura',{w:500,d:540,h:150,raio:62,borda:24,barriga:6,amassado:3,em:126,raioFio:2,pos:[0,-20,325]}),
P('Costura do canto','Assento','cs','tubo',{raio:1.8,caminho:[[-231,-271,451],[-234,-274,400],[-233,-273,345]],repetir:esp()})]);

B('Cadeira damasco rosa com esferas','Cadeiras','Assento e encosto em rolo de damasco rosa, pé de três esferas e pé coluna',['s03'],[V(10,7,[.15,.17,.905,.94])],
[M('da','Damasco rosa','#B0636A','fosco',{tipo:'damasco',cor2:'#DDA5A6',w:430,h:430}),M('no','Nogueira','#6B4226','acetinado',mad('#3C2110',{w:220,h:500}))],
[P('Assento redondo','Assento','da','bolha',{w:580,d:560,h:185,forma:2.3,formaZ:3.2,amassado:2,pos:[0,0,330]}),
P('Base do assento','Estrutura','no','torno',{perfil:[[0,0],[272,0],[278,6],[278,16],[0,16]],pos:[0,0,316]}),
P('Esfera do pé','Pés','no','esfera',{w:132,d:132,h:118,lugares:[[-185,-160,0],[-185,-160,102],[-185,-160,204]]}),
P('Pé coluna','Pés','no','loft',{secoes:[{z:0,w:120,d:105,r:50},{z:250,w:130,d:112,r:50},{z:316,w:150,d:120,r:30}],pos:[195,-130,0]}),
P('Montante','Estrutura','no','torno',{perfil:[[25,0],[25,640]],lugares:[[-200,195,0],[215,195,0]]}),
P('Esfera do encosto','Encosto','no','esfera',{w:124,d:124,h:124,pos:[250,170,590]}),
P('Encosto em rolo','Encosto','da','rolo',{raio:72,ponta:.9,amassado:2,caminho:[[210,185,655,60],[80,265,662,72],[-110,270,662,80],[-250,180,655,82],[-300,20,630,78],[-285,-110,590,70],[-235,-170,550,58]]})]);

B('Cadeira esferas laqueadas e couro','Cadeiras','Esferas de madeira laqueada, assento e encosto redondos em couro com vivo',['s04'],[V(52,11,[.09,.10,.90,.925])],
[M('co','Couro creme','#D6C9B2','acetinado',{tipo:'couro',cor2:'#BBAA90',w:150,h:150,contraste:.3}),M('ml','Madeira laqueada','#6E3A18','brilho',mad('#3F1D0A',{w:200,h:400,aneis:9})),M('vi','Vivo creme','#B9A98C','fosco')],
[P('Assento','Assento','co','bolha',{w:410,d:410,h:150,forma:2.2,formaZ:3.4,amassado:2,pos:[0,-50,316]}),
P('Disco do assento','Estrutura','ml','torno',{perfil:[[0,0],[206,0],[214,8],[214,18],[206,24],[0,24]],pos:[0,-50,294]}),
P('Esfera','Pés','ml','esfera',{w:152,d:152,h:152,lugares:[[-100,-140,0],[-100,-140,146],[95,-95,0],[95,-95,146]]}),
P('Costas em chave','Encosto','ml','placa',{plano:'XZ',h:40,borda:8,pontos:[[-128,0,6],[128,0,6],[60,430,40],[150,520,60],[192,665,120],[120,820,120],[-120,820,120],[-192,665,120],[-150,520,60],[-60,430,40]],pos:[0,215,0],rot:[-5,0,0]}),
P('Encosto redondo','Encosto','co','bolha',{w:335,d:80,h:345,forma:2,formaZ:2,amassado:1,pos:[0,165,490],rot:[-5,0,0]}),
P('Vivo do encosto','Encosto','vi','tubo',{fechado:true,suave:true,raio:2.4,caminho:anel(166,171,0,20).map(a=>[a[0],0,a[1]]),pos:[0,150,662],rot:[-5,0,0]})]);

B('Poltrona Radnor tubo e veludo ferrugem','Poltronas','Tubo de aço em laços, assento em caixa, encosto em dois gomos com botão',['s06','s05'],[V(35,13,[.09,.297,.825,.845]),V(-150,10,[.08,.355,.86,.845])],
[M('ve','Chenille ferrugem','#8A4B16','fosco',{tipo:'veludo',cor2:'#5C2E08',w:140,h:140,contraste:.6}),M('aco','Aço verde acinzentado','#4B5048','acetinado'),M('cs','Costura','#6A380E','fosco')],
[P('Laço contínuo','Estrutura','aco','tubo',{raio:13,caminho:[[-398,-375,0],[-398,-375,715,300],[-398,400,715,300],[-398,400,40,75],[-248,400,40,75],[-248,400,770,75],[-98,400,770,75],[-98,400,40,75],[70,400,40,75],[70,400,770,75],[232,400,770,75],[232,400,40,75],[398,400,40,75],[398,400,715,300],[398,-375,715,300],[398,-375,0]]}),
P('Quadro do assento','Estrutura','aco','tubo',{raio:11,fechado:true,dobra:20,caminho:[[-398,-375,165],[398,-375,165],[398,385,165],[-398,385,165]]}),
P('Assento em caixa','Assento','ve','caixa',{w:735,d:760,h:300,raio:26,borda:22,bojo:8,barriga:4,amassado:3,pos:[0,0,178]}),
P('Costura do assento','Assento','cs','costura',{w:735,d:760,h:300,raio:26,borda:22,barriga:4,amassado:3,em:282,raioFio:2,pos:[0,0,178]}),
P('Gomo do encosto','Encosto','ve','bolha',{w:390,d:200,h:440,forma:3,formaZ:2.8,amassado:4,lugares:[[-172,268,462,-7,0,0],[172,268,462,-7,0,0]]}),
P('Botão do encosto','Encosto','ve','esfera',{w:30,d:14,h:30,pos:[0,190,640]}),
P('Costura central','Encosto','cs','tubo',{raio:2,caminho:[[0,196,640],[0,190,560],[0,188,480]]}),
P('Braço meia-lua','Braços','ve','placa',{plano:'YZ',h:175,borda:36,barriga:5,amassado:3,pontos:[[-245,0,24],[245,0,24],[232,120,120],[0,238,210],[-232,120,120]],pos:[-322,-70,478],repetir:esp()})]);

B('Poltrona de couro caramelo com pufe','Poltronas','Almofadões de couro em capitonê soltos sobre estrutura de jacarandá com tiras',['s07'],[V(52,7,[.06,.487,.897,.825])],
[M('co','Couro caramelo','#9A5530','acetinado',{tipo:'couro',cor2:'#6B3518',w:160,h:160}),M('ja','Jacarandá','#3D2117','acetinado',mad('#1F0E09',{w:200,h:600})),M('ti','Tira de couro claro','#B8724A','fosco')],
[P('Pé torneado','Estrutura','ja','loft',{secoes:[{z:0,w:46,d:46,r:23},{z:300,w:74,d:74,r:30},{z:420,w:70,d:70,r:20}],lugares:[[-440,-340,0],[440,-340,0],[-440,340,0],[440,340,0]]}),
P('Travessa','Estrutura','ja','caixa',{w:880,d:46,h:112,borda:8,lugares:[[0,-340,238],[0,340,238]]}),
P('Longarina','Estrutura','ja','caixa',{w:54,d:680,h:112,borda:8,pos:[-440,0,238],repetir:esp()}),
P('Montante do encosto','Estrutura','ja','caixa',{w:58,d:46,h:330,borda:8,pos:[-440,345,400],rot:[-8,0,0],repetir:esp()}),
P('Tira de couro','Estrutura','ti','caixa',{w:870,d:62,h:6,lugares:[[0,-230,300],[0,-110,290],[0,10,286],[0,130,292],[0,250,310]]}),
P('Almofada do assento','Assento','co','bolha',{w:770,d:720,h:220,forma:3.6,formaZ:2.6,amassado:7,botoes:[[-.45,-.42],[.45,-.42],[0,0],[-.45,.42],[.45,.42]],raioBotao:70,pos:[0,-80,325],rot:[4,0,0]}),
P('Almofada do encosto','Encosto','co','bolha',{w:790,d:240,h:480,forma:3.4,formaZ:3.2,amassado:7,semente:3,faceBotao:'frente',botoes:[[-.4,.3],[.4,.3],[0,-.25]],raioBotao:70,pos:[0,330,410],rot:[-14,0,0]}),
P('Almofada do braço','Braços','co','bolha',{w:290,d:800,h:240,forma:3.4,formaZ:3,amassado:7,pos:[-480,-10,425],repetir:esp()}),
P('Pé do pufe','Pufe','ja','loft',{secoes:[{z:0,w:44,d:44,r:22},{z:280,w:68,d:68,r:26}],lugares:[[-310,-1250,0],[310,-1250,0],[-310,-850,0],[310,-850,0]]}),
P('Quadro do pufe','Pufe','ja','placa',{h:90,borda:8,pontos:[[-340,-1280],[340,-1280],[340,-820],[-340,-820]],raio:20,furos:[{x:0,y:-1050,w:590,d:370,r:10}],pos:[0,0,200]}),
P('Almofada do pufe','Pufe','co','bolha',{w:710,d:520,h:200,forma:3.6,formaZ:2.6,amassado:7,semente:5,botoes:[[-.5,-.35],[0,-.35],[.5,-.35],[-.5,.35],[0,.35],[.5,.35]],raioBotao:60,pos:[0,-1050,285]})]);

B('Poltrona de jacarandá com almofadas de lona','Poltronas','Estrutura de madeira com furo no montante, concha de couro e almofadas capitonê',['s08'],[V(-34,9,[.08,.095,.92,.865])],
[M('ja','Jacarandá','#4A2A1C','acetinado',mad('#23120B',{w:180,h:600})),M('lo','Lona bege','#A99878','fosco',{tipo:'linho',cor2:'#857557',w:60,h:60,contraste:.9}),M('co','Couro areia','#CFC4A8','acetinado',{tipo:'couro',cor2:'#B5A98A',w:150,h:150,contraste:.5}),M('bt','Botão forrado','#958565','fosco')],
[P('Montante dianteiro com furo','Estrutura','ja','placa',{plano:'YZ',h:46,pontos:[[-22,0,6],[22,0,6],[44,470,10],[44,566,22],[-44,566,22],[-44,470,10]],furos:[{x:0,y:512,w:46,d:46,r:23}],pos:[-348,-335,0],repetir:esp()}),
P('Pé traseiro','Estrutura','ja','loft',{secoes:[{z:0,w:40,d:40,r:14},{z:540,w:50,d:56,r:14,y:30}],pos:[-348,300,0],repetir:esp()}),
P('Braço','Estrutura','ja','caixa',{w:74,d:600,h:30,borda:10,raio:14,pos:[-348,10,560],repetir:esp()}),
P('Travessa lateral alta','Estrutura','ja','caixa',{w:34,d:610,h:92,borda:6,pos:[-348,0,440],repetir:esp()}),
P('Travessa lateral baixa','Estrutura','ja','caixa',{w:40,d:620,h:66,borda:8,pos:[-348,0,215],repetir:esp()}),
P('Travessa de trás','Estrutura','ja','caixa',{w:660,d:36,h:66,borda:8,pos:[0,300,215]}),
P('Concha de couro','Assento','co','concha',{espessura:14,macia:true,grade:[-320,0,320].map(x=>[[x,-420,410],[x,-220,345],[x,80,330],[x,290,470],[x,400,730]])}),
P('Almofada do assento','Almofadas','lo','bolha',{w:640,d:640,h:150,forma:4,formaZ:2.6,amassado:6,botoes:[[-.4,-.4],[.4,-.4],[-.4,.4],[.4,.4]],raioBotao:55,pos:[0,-80,395],rot:[-3,0,0]}),
P('Almofada do encosto','Almofadas','lo','bolha',{w:640,d:160,h:410,forma:4,formaZ:3.6,amassado:6,semente:4,faceBotao:'frente',botoes:[[-.4,-.35],[.4,-.35],[-.4,.4],[.4,.4]],raioBotao:55,pos:[0,300,445],rot:[-16,0,0]})]);

B('Cervejeira Home Bar preta','Cozinha','Cervejeira 49,5 × 57,8 × 84,9 cm com porta de vidro preto, visor iluminado, painel e puxador embutido',['s09'],[V(-17,12,[.222,.055,.835,.89])],
[M('pf','Preto fosco','#1A1B1D','fosco'),M('pv','Vidro preto da porta','#050506','acetinado'),M('vz','Vidro do visor','#2E3438','vidro',null,.3),M('in','Interior iluminado','#6E7478','fosco'),M('gr','Prateleira aramada','#D5D8DA','metal'),M('br','Letra clara','#EDEDEB','fosco'),M('ci','Letra cinza','#8E9092','fosco'),M('pn','Painel','#141517','acetinado')],
[P('Gabinete','Corpo','pf','caixa',{w:495,d:534,h:823,raio:8,borda:3,pos:[0,22,26]}),
P('Rodapé','Corpo','pf','caixa',{w:487,d:30,h:26,borda:3,pos:[0,-262,26]}),
P('Porta de vidro','Porta','pv','caixa',{w:493,d:38,h:716,raio:5,borda:3,pos:[0,-268,56]}),
P('Faixa do puxador','Porta','pf','caixa',{w:493,d:38,h:44,raio:5,borda:3,pos:[0,-268,774]}),
P('Cava do puxador','Porta','pn','caixa',{w:300,d:26,h:22,borda:5,pos:[-60,-282,796]}),
P('Tampa da dobradiça','Corpo','pf','caixa',{w:112,d:74,h:20,borda:6,pos:[186,-212,829]}),
P('Interior iluminado','Visor','in','caixa',{w:112,d:3,h:330,pos:[-78,-286,200]}),
P('Prateleira aramada','Visor','gr','caixa',{w:108,d:2,h:3.5,lugares:[[-78,-287.4,318],[-78,-287.4,326],[-78,-287.4,430],[-78,-287.4,438]]}),
P('Arame da prateleira','Visor','gr','caixa',{w:2,d:1.5,h:44,lugares:[-110,-94,-78,-62,-46].flatMap(x=>[[x,-287.2,272],[x,-287.2,384]])}),
P('Vidro do visor','Visor','vz','caixa',{w:118,d:2,h:336,borda:.8,pos:[-78,-288.6,197]}),
P('Painel','Painel','pn','caixa',{w:124,d:1.2,h:112,borda:.5,pos:[-95,-287.8,556]}),
P('Temperatura','Painel','br','texto',{texto:'-5',altura:22,h:.5,pos:[-97,-288.8,640]}),
P('Grau','Painel','br','texto',{texto:'C',altura:6,h:.5,pos:[-74,-288.8,650]}),
P('Tecla','Painel','ci','caixa',{w:22,d:.6,h:6,borda:.2,lugares:[[-131,-288.7,604],[-97,-288.7,604],[-63,-288.7,604],[-97,-288.7,586]]}),
P('Menos e mais','Painel','br','texto',{texto:'- +',altura:7,comprimento:22,h:.5,pos:[-97,-289.2,609]}),
P('Indicador','Painel','ci','caixa',{w:14,d:.6,h:2.4,lugares:[[-134,-288.7,652],[-134,-288.7,640],[-60,-288.7,652],[-60,-288.7,640],[-97,-288.7,574],[-97,-288.7,568]]}),
P('Home Bar','Porta','ci','texto',{texto:'HOME BAR',altura:8,comprimento:76,h:.5,pos:[186,-287.4,790]}),
P('Pé','Pés','pf','torno',{perfil:[[20,0],[22,4],[22,26]],lugares:[[-205,-215,0],[205,-215,0],[-205,245,0],[205,245,0]]})]);

{const h=t=>{const a=t*90*g;return[R1(248*Math.sin(a)),R1(-150+400*Math.cos(a)),R1(446+362*Math.pow(Math.cos(a),.8))]},ts=[-.76,-.57,-.38,-.19,0,.19,.38,.57,.76];
B('Cadeira curva com palhinha','Cadeiras','Arco de madeira com varetas finas, assento de palhinha e pés torneados',['s10'],[V(0,5,[.556,.432,.835,.79],5)],
[M('ma','Madeira mel','#7C4A28','acetinado',mad('#4A2713',{w:160,h:500})),M('va','Vareta escura','#2A211D','acetinado'),M('pa','Palhinha','#C9A76E','fosco',{tipo:'palhinha',cor2:'#7A5630',w:60,h:60})],
[P('Quadro do assento','Assento','ma','placa',{h:30,raio:70,pontos:[[-240,-215],[240,-215],[240,215],[-240,215]],furos:[{x:0,y:0,w:400,d:350,r:52}],pos:[0,0,422]}),
P('Palhinha','Assento','pa','placa',{h:5,raio:52,pontos:[[-203,-178],[203,-178],[203,178],[-203,178]],pos:[0,0,438]}),
P('Pé torneado','Pés','ma','torno',{perfil:[[9,0],[17,360],[18,424]],lugares:[[-212,-188,0,3,-3,0],[212,-188,0,3,3,0],[-200,186,0,-3,-3,0],[200,186,0,-3,3,0]]}),
P('Arco do encosto','Encosto','ma','tubo',{raio:11,suave:true,caminho:[-1,-.875,-.75,-.625,-.5,-.375,-.25,-.125,0,.125,.25,.375,.5,.625,.75,.875,1].map(h)}),
...ts.map((t,i)=>P('Vareta '+(i+1),'Encosto','va','tubo',{raio:3.6,caminho:[[R1(222*Math.sin(t*82*g)),R1(8+196*Math.cos(t*82*g)),448],h(t)]}))])}

B('Poltrona concha de couro creme','Poltronas','Concha de couro creme com botões suspensa em estrutura de madeira com braços largos',['s11'],[V(-40,9,[.075,.31,.945,.82])],
[M('ma','Imbuia','#6C3A26','acetinado',mad('#3D1C10',{w:180,h:600})),M('co','Couro creme','#D9CDB9','acetinado',{tipo:'couro',cor2:'#C2B49C',w:160,h:160,contraste:.45}),M('la','Pino de latão','#B8944E','metal'),M('cs','Costura creme','#B9AB92','fosco')],
[P('Pé','Estrutura','ma','caixa',{w:56,d:46,h:520,raio:14,borda:5,lugares:[[-352,-300,0],[352,-300,0],[-352,300,0],[352,300,0]]}),
P('Braço largo','Estrutura','ma','caixa',{w:86,d:770,h:24,raio:20,borda:9,pos:[-352,0,520],repetir:esp()}),
P('Longarina','Estrutura','ma','caixa',{w:30,d:560,h:62,borda:6,pos:[-352,0,268],repetir:esp()}),
P('Travessa','Estrutura','ma','caixa',{w:660,d:30,h:62,borda:6,lugares:[[0,-290,180],[0,290,268]]}),
P('Pino de latão','Estrutura','la','esfera',{w:9,d:5,h:9,lugares:[[-352,-324,300],[-352,-324,440],[352,-324,300],[352,-324,440]]}),
P('Apoio de couro','Braços','co','caixa',{w:116,d:185,h:30,raio:14,borda:13,bojo:4,pos:[-352,-70,544],repetir:esp()}),
P('Encosto e abas','Encosto','co','rolo',{raio:100,ponta:.7,amassado:3,caminho:[[-318,-250,470,64,80],[-345,-60,505,78,130],[-300,170,545,92,185],[-155,300,565,98,205],[0,330,570,98,210],[155,300,565,98,205],[300,170,545,92,185],[345,-60,505,78,130],[318,-250,470,64,80]]}),
P('Fundo da concha','Encosto','co','bolha',{w:600,d:540,h:280,forma:2.6,formaZ:2.4,amassado:2,pos:[0,70,325]}),
P('Assento','Assento','co','caixa',{w:650,d:640,h:190,raio:70,borda:48,bojo:14,barriga:6,amassado:3,pos:[0,-120,298]}),
P('Botão','Encosto','co','esfera',{w:24,d:12,h:24,lugares:[[-95,236,610],[95,236,610]]})]);

B('Poltrona listrada azul com pés bola','Poltronas','Pufe redondo com encosto baixo em rolo, listras azuis e pés de madeira em bola',['s12'],[V(-30,14,[.088,.276,.905,.77])],
[M('li','Listrado azul','#B3C6D9','fosco',{tipo:'listras',cor2:'#E4E7E6',largura:.5,w:31,h:200,contraste:.8}),M('me','Madeira mel','#B8823E','acetinado',mad('#8A5A22',{w:120,h:300,aneis:8})),M('cs','Costura','#9DB4CA','fosco')],
[P('Assento','Assento','li','caixa',{w:820,d:780,h:305,raio:380,borda:105,bojo:18,barriga:9,amassado:3,pos:[0,0,66]}),
P('Encosto em rolo','Encosto','li','rolo',{raio:115,ponta:.85,amassado:3,veio:'volta',caminho:[[-335,-110,440,100,150],[-352,90,452,112,172],[-215,290,458,118,182],[0,338,460,120,184],[215,290,458,118,182],[352,90,452,112,172],[335,-110,440,100,150]]}),
P('Pé bola','Pés','me','esfera',{w:132,d:132,h:96,lugares:[[-255,-235,0],[255,-235,0],[-255,235,0],[255,235,0]]})]);

B('Poltrona de couro verde com pés palito','Poltronas','Concha de couro verde bem cheia com almofada solta e vivo, estrutura de madeira escura',['s13'],[V(-34,13,[.108,.275,.925,.76])],
[M('co','Couro verde oliva','#3F4320','acetinado',{tipo:'couro',cor2:'#262A10',w:170,h:170,contraste:1}),M('ma','Madeira escura','#3B1F15','acetinado',mad('#1E0E09',{w:140,h:500})),M('vi','Vivo verde','#3A3D1C','acetinado')],
[P('Pé palito','Estrutura','ma','torno',{perfil:[[16,0],[25,300],[24,410],[20,430]],lugares:[[-385,-320,0,3,-3,0],[385,-320,0,3,3,0],[-370,320,0,-3,-3,0],[370,320,0,-3,3,0]]}),
P('Travessa','Estrutura','ma','tubo',{raio:19,caminho:[[-378,-312,235],[378,-312,235]]}),
P('Longarina','Estrutura','ma','tubo',{raio:17,caminho:[[-378,-312,235],[-364,312,235]],repetir:esp()}),
P('Corpo','Encosto','co','bolha',{w:780,d:720,h:250,forma:2.7,formaZ:2.6,amassado:2,pos:[0,20,232]}),
P('Encosto e braços','Encosto','co','rolo',{raio:150,ponta:.8,amassado:4,caminho:[[-395,-260,440,115,165],[-425,-60,475,135,215],[-365,200,505,150,245],[-185,345,522,160,258],[0,378,526,160,262],[185,345,522,160,258],[365,200,505,150,245],[425,-60,475,135,215],[395,-260,440,115,165]]}),
P('Almofada do assento','Assento','co','caixa',{w:650,d:640,h:150,raio:215,borda:50,bojo:22,barriga:7,amassado:5,pos:[0,-100,345]}),
P('Vivo da almofada','Assento','vi','costura',{w:650,d:640,h:150,raio:215,borda:50,barriga:7,amassado:5,em:75,raioFio:3,pos:[0,-100,345]}),
P('Costura do encosto','Encosto','vi','tubo',{raio:2,suave:true,caminho:[[-150,262,470],[-158,240,600],[-162,300,760]]})]);

B('Cadeira pétalas pied-de-poule','Cadeiras','Encosto em leque de gomos colados, braços em rolo com topo de nogueira, tecido pied-de-poule e base cônica',['s14'],[V(-18,11,[.255,.285,.75,.777])],
[M('pp','Pied-de-poule marrom','#EADFD0','fosco',{tipo:'pied',cor2:'#6B4A3A',w:26,h:26}),M('no','Nogueira','#70462F','acetinado',mad('#40241A',{w:260,h:500}))],
[P('Base cônica','Base','no','torno',{perfil:[[0,0],[216,0],[220,6],[218,16],[138,305],[0,305]]}),
P('Assento','Assento','pp','caixa',{w:510,d:520,h:122,raio:64,borda:36,bojo:8,barriga:4,amassado:2,pos:[0,-34,303]}),
...[[0,425],[-38,405],[38,405],[-75,360],[75,360]].map(([a,h],i)=>P('Gomo do encosto '+(i+1),'Encosto','pp','bolha',{w:236,d:180,h,forma:3,formaZ:2.4,pe:.34,amassado:2,semente:i,pos:[R1(-268*Math.sin(a*g)),R1(250*Math.cos(a*g)),298],rot:[0,0,R1(a)]})),
P('Gomo do braço','Braços','pp','bolha',{w:172,d:330,h:215,forma:3.2,formaZ:2.6,amassado:2,semente:7,pos:[-272,-118,300],repetir:esp()}),
P('Topo de nogueira do braço','Braços','no','torno',{suave:true,perfil:[[0,0],[15,2],[24,14],[24,214],[15,228],[0,230]],pos:[-274,-290,292],repetir:esp()})]);

{const zs=[100,420,740,1060,1380],xs=[[-560,330,640],[-700,-90,330],[-520,300,680],[-680,-140,400],[-600,620]],L=[];xs.slice(0,4).forEach((r,k)=>r.forEach(x=>{for(let i=0;i<4;i++)L.push([x,(k%2?40:-30),zs[k]+38+i*70])}));
B('Estante de contas de madeira clara','Armários','Cinco prateleiras de bordo apoiadas em pilhas de contas torneadas',['s15'],[V(-58,3,[0,.03,.84,.9],2.2)],
[M('bo','Bordo claro','#E7DAC3','acetinado',mad('#CDBB9C',{w:300,h:1200,contraste:.45}))],
[P('Prateleira','Prateleiras','bo','caixa',{w:1800,d:300,h:40,raio:34,borda:5,fio:'x',lugares:zs.map(z=>[0,0,z])}),
P('Conta torneada','Colunas','bo','esfera',{w:122,d:122,h:84,lugares:L}),
P('Pé cilíndrico','Pés','bo','torno',{perfil:[[56,0],[58,4],[58,100]],lugares:[[-650,0,0],[650,0,0],[0,0,0]]})])}

B('Cadeira giratória com encosto em gomos','Cadeiras','Base cônica de nogueira, assento redondo e encosto em rolo de gomos com esferas de bronze',['s16'],[V(0,6,[.297,.27,.78,.73])],
[M('fl','Flanela creme','#E5D9C5','fosco',{tipo:'la',cor2:'#C8B99F',w:110,h:110,contraste:.7}),M('no','Nogueira','#6F4530','acetinado',mad('#40241A',{w:260,h:500})),M('br','Bronze acetinado','#B08C68','metal')],
[P('Rodapé de bronze','Base','br','torno',{perfil:[[0,0],[206,0],[208,3],[208,14],[0,14]]}),
P('Base cônica','Base','no','torno',{perfil:[[202,14],[122,328],[0,328]]}),
P('Assento redondo','Assento','fl','torno',{suave:true,perfil:[[0,0],[240,0],[264,8],[272,30],[272,62],[262,84],[236,94],[0,100]],pos:[0,0,328]}),
P('Costura do assento','Assento','fl','tubo',{raio:2.4,fechado:true,suave:true,caminho:anel(273.5,273.5,0,28),pos:[0,0,374]}),
P('Haste','Estrutura','br','tubo',{raio:8,dobra:26,caminho:[[-238,-50,566],[-238,-50,352],[-150,-50,352]],repetir:esp()}),
P('Haste traseira','Estrutura','br','tubo',{raio:8,caminho:[[-110,212,352],[-110,212,560]],repetir:esp()}),
...[-102,-85,-68,-51,-34,-17,0,17,34,51,68,85,102].map((a,i)=>P('Gomo '+(i+1),'Encosto','fl','bolha',{w:76,d:104,h:104,forma:3,formaZ:2.4,amassado:1,semente:i,pos:[R1(-240*Math.sin(a*g)),R1(5+240*Math.cos(a*g)),545],rot:[0,0,R1(a)]})),
P('Esfera de bronze','Encosto','br','esfera',{w:66,d:66,h:66,pos:[-246,-62,566],repetir:esp()})]);

B('Aparador off-white com pés esfera','Armários','Corpo de cantos redondos, portas com base em arco, tampo de madeira clara e seis esferas pretas',['s17'],[V(0,5,[.088,.356,.912,.76])],
[M('la','Laca off-white','#E4DDD0','acetinado'),M('ma','Carvalho claro','#DBC4A4','fosco',mad('#C2A680',{w:300,h:1400,contraste:.5})),M('pr','Preto brilhante','#131314','brilho')],
[P('Tampo','Tampo','ma','caixa',{w:1800,d:450,h:22,raio:218,borda:6,fio:'x',pos:[0,0,548]}),
P('Corpo','Corpo','la','caixa',{w:1764,d:432,h:416,raio:206,borda:3,pos:[0,0,128]}),
P('Base','Corpo','ma','caixa',{w:1740,d:416,h:14,raio:200,fio:'x',pos:[0,0,114]}),
P('Recuo de madeira','Corpo','ma','caixa',{w:1380,d:8,h:150,pos:[0,-215,128]}),
P('Porta central','Portas','la','placa',{plano:'XZ',h:18,borda:2,pontos:[[-226,0,112],[226,0,112],[226,408,2],[-226,408,2]],lugares:[[-229,-229,134],[229,-229,134]]}),
P('Porta de canto','Portas','la','placa',{plano:'XZ',h:18,borda:2,pontos:[[-112,0,2],[112,0,112],[112,408,2],[-112,408,2]],pos:[-572,-229,134]}),
P('Porta de canto direita','Portas','la','placa',{plano:'XZ',h:18,borda:2,pontos:[[-112,0,112],[112,0,2],[112,408,2],[-112,408,2]],pos:[572,-229,134]}),
P('Puxador esfera','Ferragens','pr','esfera',{w:42,d:42,h:42,lugares:[[-486,-262,488],[-430,-262,488],[430,-262,488],[486,-262,488]]}),
P('Haste do puxador','Ferragens','pr','torno',{perfil:[[8,0],[8,26]],rot:[90,0,0],lugares:[[-486,-228,509,90,0,0],[-430,-228,509,90,0,0],[430,-228,509,90,0,0],[486,-228,509,90,0,0]]}),
P('Pé esfera','Pés','pr','esfera',{w:132,d:132,h:122,lugares:[[-700,-110,0],[0,-110,0],[700,-110,0],[-700,110,0],[0,110,0],[700,110,0]]})]);
B('Sofá Juba','Sofás','Sofá Juba (Dunelli, design Maurício Bomfim): base roliça com frente e costas em gomos verticais, pontas lisas e arredondadas, encosto em rolo que vira braço e afina até a frente, dois assentos',['j01','j02'],[V(-24,17,[.042,.287,.961,.824]),V(180,4,[.023,.32,.977,.66])],
[M('bo','Bouclé mescla gelo','#D6D3CD','fosco',{tipo:'boucle',cor2:'#A7A49E',w:95,h:95,contraste:.75})],
[P('Base roliça','Base','bo','caixa',{w:2960,d:1050,h:310,raio:340,borda:150,bojo:8,amassado:3,pos:[0,0,0]}),
P('Lombada da base','Base','bo','caixa',{w:2960,d:640,h:490,raio:300,borda:225,bojo:6,amassado:3,pos:[0,205,0]}),
P('Ponta arredondada','Base','bo','bolha',{w:650,d:1090,h:496,forma:2.7,formaZ:2.5,pe:.12,amassado:3,lugares:[[-1378,0,0],[1378,0,0]]}),
P('Gomos da frente','Base','bo','capitone',{w:2500,colunas:36,linhas:1,k:4,kv:6,espessura:22,cheio:11,amassado:0,perfil:[[-330,6],[-470,28],[-527,100],[-531,190],[-500,262],[-410,300]]}),
P('Gomos das costas','Base','bo','capitone',{w:2400,colunas:34,linhas:1,k:4,kv:5,espessura:22,cheio:11,amassado:0,perfil:[[440,492],[512,440],[530,250],[516,60],[450,12]]}),
P('Encosto e braço','Encosto','bo','rolo',{raio:150,ponta:.8,amassado:3,semente:2,caminho:[[14,300,566,160,112],[700,304,568,160,112],[1230,296,564,160,110],[1466,205,552,160,104],[1540,30,520,165,96],[1512,-160,470,150,86],[1440,-330,415,118,68],[1360,-445,372,74,42]],repetir:esp()}),
P('Assento','Assentos','bo','caixa',{w:1350,d:760,h:172,raio:120,borda:74,bojo:14,barriga:7,amassado:4,lugares:[[-680,-140,288],[680,-140,288]]})]);
Exemplos[Exemplos.length-1].fornecedores=[{nome:'Sofá Juba, Dunelli',url:'https://dunelli.com.br/produto/sofa/juba-4/',obs:'o próprio produto: 2 lugares com 2 braços de 2,90 a 4,10 m de largura, profundidade 1,05 m, altura 0,70 m'}];
}