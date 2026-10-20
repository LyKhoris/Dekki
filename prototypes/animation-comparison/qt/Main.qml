import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

ApplicationWindow {
 id: root; visible: true; width: 1280; height: 800; title: "Dekki · Qt Quick comparison PROTOTYPE"; color: "#111116"
 property bool opened: false
 property bool energetic: false
 property bool reduced: osReducedMotion
 property bool performance: false
 property bool filtered: false
 property bool shuffled: false
 property var available: []
 property var slots: []
 property var mounted: []
 property var cardObjects: ({})
 property int nextArrival: 4500
 property int streamLeft: 0
 property int dealEpoch: 0
 property real totalHeight: 0
 property var selected: null
 property bool detail: false
 property bool initializingOverlay: false
 property int zoomGeneration: 0
 property rect sourceRect: Qt.rect(0,0,10,10)
 property color ambient: "#242335"
 property string status: "Home · local synthetic artwork"
 property int stressTick: 0
 property real stressStartedAt: 0
 function log(action) { evidence.event("state", {action: action, available: available.length, mounted: mounted.length, selected: selected ? selected.id : -1, reduced: reduced, performance: performance, energetic: energetic, viewport: [width,height], scroll: grid.contentY}) }
 function reset() { zoomGeneration++;startup.stop();stressTimer.stop();streamTimer.stop();fullTimer.stop();selected=null;outgoing=null;fullReady=false;passOffset=0;passOpacity=1;initializingOverlay=false;available=corpus.slice(0,Math.min(itemCount,4500)); nextArrival=4500; streamLeft=0; filtered=false; shuffled=false; grid.contentY=0; detail=false; opened=false; layout(); log("reset") }
 function hash(id) { return (id*1103515245+20261020)%2147483648 }
 function layout() {
  var works=available.filter(function(w){return !filtered || w.id%3!==0}); works.sort(function(a,b){return shuffled ? hash(a.id)-hash(b.id) : b.bookmarks-a.bookmarks || a.id-b.id});
  var cols=Math.max(1,Math.floor((grid.width-24+12)/232));var cw=(grid.width-24-(cols-1)*12)/cols;var ys=[];for(var k=0;k<cols;k++)ys.push(12);
  var result=[];for(var i=0;i<works.length;i++){var col=ys.indexOf(Math.min.apply(null,ys));var w=works[i];var h=Math.min(400,cw*w.height/w.width);var actualW=h*w.width/w.height;result.push({work:w,x:12+col*(cw+12)+(cw-actualW)/2,y:ys[col],w:actualW,h:h,index:i});ys[col]+=h+12;}
  slots=result; totalHeight=Math.max.apply(null,ys); refresh();
 }
 function refresh(){ var top=grid.contentY-500,bottom=grid.contentY+grid.height+500; mounted=slots.filter(function(s){return s.y+s.h>=top&&s.y<=bottom}); var wanted={};for(var j=0;j<mounted.length;j++){var slot=mounted[j];wanted[slot.work.id]=true;if(cardObjects[slot.work.id]){cardObjects[slot.work.id].slot=slot;cardObjects[slot.work.id].leaving=false}else{cardObjects[slot.work.id]=cardFactory.createObject(grid.contentItem,{slot:slot})}}for(var key in cardObjects){if(!wanted[key]){cardObjects[key].leaving=true;delete cardObjects[key]}} if(!detail&&mounted.length){var r=0,g=0,b=0,n=0;for(var m=0;m<mounted.length;m++){var v=mounted[m];if(v.y+v.h<grid.contentY||v.y>grid.contentY+grid.height)continue;var c=v.work.palette[0];r+=parseInt(c.slice(1,3),16);g+=parseInt(c.slice(3,5),16);b+=parseInt(c.slice(5,7),16);n++}if(n)ambient=Qt.rgba(r/n/255,g/n/255,b/n/255,1)} }
 function deal(){opened=true;dealEpoch++;status="Deal · "+(energetic?"energetic":"standard");log("deal")}
 function stream(){streamLeft=12;streamTimer.start();log("stream")}
 function openWork(slot){
  if(!slot)return;
  var initialize=selected===null||overlay.overlayOpacity<=0;
  var generation=++zoomGeneration;
  if(initialize)initializingOverlay=true;
  sourceRect=Qt.rect(slot.x,slot.y-grid.contentY+grid.y,slot.w,slot.h);
  selected=slot.work;fullReady=false;ambient=selected.palette[0];
  if(initialize){
   // Evaluate source bindings while Behaviors are disabled, before travel starts.
   var presentation=[overlay.x,overlay.y,overlay.width,overlay.height];
   Qt.callLater(function(){if(generation!==zoomGeneration)return;initializingOverlay=false;detail=true;fullTimer.restart();log("zoom")});
  }else{detail=true;fullTimer.restart();log("zoom")}
 }
 function zoom(){if(detail){detail=true;return} if(selected){var s=slots.find(function(v){return v.work.id===selected.id});if(s){openWork(s);return}}openWork(mounted.find(function(s){return s.y>=grid.contentY})||mounted[0])}
 function back(){zoomGeneration++;initializingOverlay=false;if(selected){var destination=slots.find(function(s){return s.work.id===selected.id});if(destination)sourceRect=Qt.rect(destination.x,destination.y-grid.contentY+grid.y,destination.w,destination.h)}detail=false;log("back");refresh()}
 function lateral(direction){if(!selected||!slots.length)return;zoomGeneration++;initializingOverlay=false;detail=true;var index=slots.findIndex(function(s){return s.work.id===selected.id});var slot=slots[(index+direction+slots.length)%slots.length];outgoing=selected;outgoingOffset=0;outgoingOpacity=1;selected=slot.work;sourceRect=Qt.rect(slot.x,slot.y-grid.contentY+grid.y,slot.w,slot.h);passOffset=direction*width*.35;passOpacity=0;fullReady=false;fullTimer.restart();ambient=selected.palette[0];Qt.callLater(function(){passOffset=0;passOpacity=1;outgoingOffset=-direction*width*.35;outgoingOpacity=0});log(direction>0?"next":"previous")}
 function shuffle(){shuffled=!shuffled;layout();log("shuffle")}
 function filter(){filtered=!filtered;layout();log("filter")}
 function stress(){opened=true;stressTick=0;stressStartedAt=Date.now();stressTimer.restart();deal();log("stress_start")}
 Component.onCompleted: { reset(); if(autoRun)startup.start() }
 Timer{id:startup;interval:500;onTriggered:stress()}
 Timer{id:streamTimer;interval:750;repeat:true;onTriggered:{if(streamLeft<=0||nextArrival>=Math.min(itemCount,corpus.length)){stop();return}available=available.concat([corpus[nextArrival++]]);streamLeft--;layout();log("arrival")}}
 Timer{id:stressTimer;interval:16;repeat:true;onTriggered:{var previous=stressTick;stressTick=Date.now()-stressStartedAt;function crossed(t){return previous<t&&stressTick>=t}if(crossed(1200))stream();if(stressTick>1200&&stressTick<8000)grid.contentY=Math.max(0,Math.min(totalHeight-grid.height,(1-Math.cos((stressTick-1200)/6800*Math.PI*2))*grid.height*1.5));if(crossed(8000))zoom();if(crossed(8180))back();if(crossed(8340))zoom();if(crossed(8790))lateral(1);if(crossed(9090))lateral(-1);if(crossed(9540))back();if(crossed(10040))filter();if(crossed(10540))shuffle();if(stressTick>=15000){stop();status="Stress complete · idle";log("stress_end")}}}
 Rectangle{anchors.fill:parent;color:ambient;opacity:.24;Behavior on color{ColorAnimation{duration:reduced?100:1000}}}
 Flow{id:toolbar;z:100;anchors.top:parent.top;anchors.left:parent.left;anchors.right:parent.right;spacing:4;padding:8
  Repeater{model:["Open Deck","Deal","Stream","Shuffle","Filter","Zoom","Previous","Next","Back","Stress","Reset"];delegate:Button{required property string modelData;text:modelData;onClicked:{switch(modelData){case "Open Deck":case "Deal":deal();break;case "Stream":stream();break;case "Shuffle":shuffle();break;case "Filter":filter();break;case "Zoom":zoom();break;case "Previous":lateral(-1);break;case "Next":lateral(1);break;case "Back":back();break;case "Stress":stress();break;case "Reset":reset();break}}}}
  CheckBox{text:"Energetic";checked:energetic;onToggled:energetic=checked}CheckBox{text:"Reduced motion";checked:reduced;onToggled:reduced=checked}CheckBox{text:"Performance";checked:performance;onToggled:performance=checked}
 }
 Label{id:stateLabel;z:100;anchors.top:toolbar.bottom;anchors.left:parent.left;text:status+" · "+available.length+" available / "+mounted.length+" mounted";color:"white";padding:8}
 Flickable{id:grid;anchors.top:stateLabel.bottom;anchors.bottom:parent.bottom;anchors.left:parent.left;anchors.right:parent.right;contentHeight:totalHeight;clip:true;visible:opened;onContentYChanged:refresh();onWidthChanged:layout();onHeightChanged:refresh();ScrollBar.vertical:ScrollBar{}
 }
 Component{id:cardFactory;Item{id:card;required property var slot;property bool leaving:false;property bool arrived:false;property real arrivalLift:slot.work.id>=4500?24:0;Component.onCompleted:Qt.callLater(function(){card.arrived=true;card.arrivalLift=0});Behavior on arrivalLift{enabled:arrivalLift===0;NumberAnimation{duration:reduced?0:350;easing.type:Easing.OutBack}}opacity:leaving||!arrived?0:1;Behavior on opacity{NumberAnimation{duration:reduced?80:180}}Timer{running:card.leaving;interval:200;onTriggered:card.destroy()}x:slot.x;y:slot.y;width:slot.w;height:slot.h;z:mouse.containsMouse?2:0
   Behavior on x{NumberAnimation{duration:reduced?0:350;easing.type:Easing.OutBack;easing.overshoot:energetic?1.2:.6}}Behavior on y{NumberAnimation{duration:reduced?0:350;easing.type:Easing.OutBack;easing.overshoot:energetic?1.2:.6}}
   property real dealOffset:0;property real dealScale:1;property real dealOpacity:1
   Connections{target:root;function onDealEpochChanged(){if(card.slot.y+card.slot.h<grid.contentY||card.slot.y>grid.contentY+grid.height)return;card.dealOffset=reduced?0:energetic?60:40;card.dealScale=reduced?1:energetic?.82:.9;card.dealOpacity=0;dealDelay.restart()}}
   Timer{id:dealDelay;interval:reduced?0:Math.min(energetic?450:330,(card.slot.index%20)*(energetic?45:30));onTriggered:{card.dealOffset=0;card.dealScale=1;card.dealOpacity=1}}
   Behavior on dealOffset{enabled:dealOffset===0;NumberAnimation{duration:energetic?1000:850;easing.type:Easing.OutBack;easing.overshoot:energetic?1.5:.7}}
   Behavior on dealScale{enabled:dealScale===1;NumberAnimation{duration:energetic?1000:850;easing.type:Easing.OutBack}}
   Behavior on dealOpacity{enabled:dealOpacity===1;NumberAnimation{duration:reduced?80:250}}
   Item{anchors.fill:parent;transform:[Translate{y:card.dealOffset+card.arrivalLift+(mouse.containsMouse&&!reduced?(energetic?-9:-6):0)},Scale{origin.x:card.width/2;origin.y:card.height/2;xScale:card.dealScale*(reduced?1:mouse.pressed?.98:mouse.containsMouse?(energetic?1.05:1.035):1);yScale:xScale;Behavior on xScale{NumberAnimation{duration:reduced?0:140}}}]
opacity:card.dealOpacity*(selected&&selected.id===card.slot.work.id&&(detail||overlay.overlayOpacity>0)?0:1)
    Rectangle{visible:!performance&&mouse.containsMouse;anchors.fill:parent;anchors.margins:-5;color:"#70000000";radius:8}
    Image{anchors.fill:parent;source:assetRoot+card.slot.work.thumbnail;asynchronous:true;sourceSize.width:Math.ceil(card.width*Screen.devicePixelRatio);fillMode:Image.PreserveAspectFit;cache:true}
    Rectangle{anchors.bottom:parent.bottom;width:parent.width;height:35;color:"#bb111116";opacity:mouse.containsMouse?1:0;Behavior on opacity{NumberAnimation{duration:reduced?80:120}}Text{anchors.centerIn:parent;text:"♥ "+card.slot.work.bookmarks+"   Open ↗";color:"white"}}
   }
   MouseArea{id:mouse;anchors.fill:parent;hoverEnabled:true;onClicked:openWork(card.slot)}
  }}
 Rectangle{visible:!opened;anchors.centerIn:parent;width:250;height:340;radius:18;color:ambient;Image{anchors.fill:parent;anchors.margins:8;source:corpus.length?assetRoot+corpus[0].thumbnail:"";fillMode:Image.PreserveAspectFit}MouseArea{anchors.fill:parent;onClicked:deal()}Text{anchors.bottom:parent.bottom;anchors.horizontalCenter:parent.horizontalCenter;text:"OPEN DECK ↗";color:"white";font.pixelSize:24}}
 property bool fullReady:false
 property var outgoing:null
 property real outgoingOffset:0
 property real outgoingOpacity:0
 Behavior on outgoingOffset{NumberAnimation{duration:reduced?0:280;easing.type:Easing.OutCubic}}
 Behavior on outgoingOpacity{NumberAnimation{duration:reduced?80:280}}
 property real passOffset:0
 property real passOpacity:1
 Behavior on passOffset{NumberAnimation{duration:reduced?0:280;easing.type:Easing.OutCubic}}
 Behavior on passOpacity{NumberAnimation{duration:reduced?80:280}}
 Timer{id:fullTimer;interval:180;onTriggered:{fullReady=true}}
 Rectangle{z:20;anchors.fill:parent;color:"#dd111116";opacity:detail?1:0;visible:opacity>0;Behavior on opacity{NumberAnimation{duration:reduced?80:300}}MouseArea{anchors.fill:parent;onClicked:back()}}
 Image{z:21;visible:detail&&outgoing!==null;x:(root.width-width)/2+outgoingOffset;y:(root.height-height)/2;width:outgoing?Math.min(root.width*.85,root.height*.85*outgoing.width/outgoing.height):0;height:outgoing?width*outgoing.height/outgoing.width:0;source:outgoing?assetRoot+outgoing.thumbnail:"";opacity:outgoingOpacity;fillMode:Image.PreserveAspectFit}
 Item{id:overlay;z:21;visible:selected!==null&&(detail||overlayOpacity>0);property real overlayOpacity:detail?1:0;opacity:overlayOpacity*passOpacity
  property real targetHeight:selected?Math.min(root.height*.85,root.width*.85*selected.height/selected.width):10
  property real targetWidth:selected?targetHeight*selected.width/selected.height:10
  x:detail?(root.width-targetWidth)/2+passOffset:sourceRect.x;y:detail?(root.height-targetHeight)/2:sourceRect.y;width:detail?targetWidth:sourceRect.width;height:detail?targetHeight:sourceRect.height
  Behavior on x{enabled:!reduced&&!initializingOverlay;SpringAnimation{spring:reduced?100:4;damping:energetic?.22:.32;epsilon:.1}}Behavior on y{enabled:!reduced&&!initializingOverlay;SpringAnimation{spring:reduced?100:4;damping:energetic?.22:.32;epsilon:.1}}Behavior on width{enabled:!reduced&&!initializingOverlay;SpringAnimation{spring:reduced?100:4;damping:energetic?.22:.32;epsilon:.1}}Behavior on height{enabled:!reduced&&!initializingOverlay;SpringAnimation{spring:reduced?100:4;damping:energetic?.22:.32;epsilon:.1}}
  Behavior on overlayOpacity{NumberAnimation{duration:reduced?80:450}}
  Image{anchors.fill:parent;source:selected?assetRoot+selected.thumbnail:"";asynchronous:true;fillMode:Image.PreserveAspectFit}
  Image{anchors.fill:parent;source:selected&&fullReady?assetRoot+selected.full:"";asynchronous:true;fillMode:Image.PreserveAspectFit;opacity:status===Image.Ready?1:0;Behavior on opacity{NumberAnimation{duration:reduced?80:180}}}
 }
 Shortcut{sequence:"D";onActivated:deal()}Shortcut{sequence:"S";onActivated:stream()}Shortcut{sequence:"R";onActivated:shuffle()}Shortcut{sequence:"F";onActivated:filter()}Shortcut{sequence:"Z";onActivated:zoom()}Shortcut{sequence:"P";onActivated:lateral(-1)}Shortcut{sequence:"N";onActivated:lateral(1)}Shortcut{sequence:"Escape";onActivated:back()}Shortcut{sequence:"X";onActivated:stress()}Shortcut{sequence:"0";onActivated:reset()}Shortcut{sequence:"V";onActivated:energetic=!energetic}
}
