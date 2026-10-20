const {app,BrowserWindow}=require('electron');
app.whenReady().then(()=>{const w=new BrowserWindow({width:1280,height:800,backgroundColor:'#111116',webPreferences:{contextIsolation:true,nodeIntegration:false}});w.loadURL(process.env.DEKKI_URL);});
app.on('window-all-closed',()=>app.quit());
