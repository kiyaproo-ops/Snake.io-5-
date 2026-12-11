/* MQTT transport. Public brokers are best-effort and are not private or guaranteed. */
(() => {
  const ROOT = "snake4_k9m4x2"; // Shared, app-specific namespace; all players use the same prefix.
  const BROKERS = [
    "wss://broker.emqx.io:8084/mqtt",
    "wss://broker.hivemq.com:8884/mqtt",
    "wss://test.mosquitto.org:8081"
  ];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  class SnakeNet extends EventTarget {
    constructor(){ super(); this.client=null; this.url=""; this.base=""; this.role=""; this.connected=false; this.attempt=0; this.handlers=[]; }
    emitEvent(type,detail){ this.dispatchEvent(new CustomEvent(type,{detail})); }
    async connect(room, role, id, onStatus){
      this.base=`${ROOT}/${room}`; this.role=role; this.id=id;
      if(!window.mqtt) throw new Error("MQTT.js failed to load");
      let lastError;
      for(let i=0;i<BROKERS.length;i++){
        this.url=BROKERS[i]; onStatus?.(`Connecting ${i+1}/${BROKERS.length}…`);
        try {
          await new Promise((resolve,reject)=>{
            let settled=false;
            const client=mqtt.connect(this.url,{
              clientId:`s4_${id}_${Math.random().toString(16).slice(2,8)}`,
              clean:true,connectTimeout:6500,keepalive:15,
              reconnectPeriod:0,
              will:{topic:`${this.base}/presence`,payload:JSON.stringify(["left",id]),qos:1,retain:true}
            });
            this.client=client;
            const timer=setTimeout(()=>{if(!settled){settled=true;client.end(true);reject(new Error("Broker timeout"));}},7200);
            client.once("connect",()=>{if(settled)return;settled=true;clearTimeout(timer);this.connected=true;resolve();});
            client.once("error",e=>{if(!settled){settled=true;clearTimeout(timer);client.end(true);reject(e);}});
            client.on("close",()=>{this.connected=false;this.emitEvent("status",{connected:false,text:"Disconnected"});});
            client.on("message",(topic,payload,packet)=>this.emitEvent("message",{topic,payload:payload.toString(),retained:packet?.retain}));
          });
          onStatus?.(`Connected via ${new URL(this.url).hostname}`);
          this.emitEvent("status",{connected:true,text:"Connected"});
          return this;
        } catch(e){ lastError=e; }
      }
      throw lastError || new Error("No MQTT broker available");
    }
    subscribe(suffix){ return new Promise((res,rej)=>this.client.subscribe(`${this.base}/${suffix}`,{qos:1},e=>e?rej(e):res())); }
    publish(suffix,data,retain=false){
      if(!this.connected || !this.client) return false;
      const payload=typeof data==="string"?data:JSON.stringify(data);
      this.client.publish(`${this.base}/${suffix}`,payload,{qos:retain?1:0,retain},()=>{});
      return true;
    }
    async close(){
      if(this.client){
        // Explicit retained departure marker; LWT is the backup for abrupt exits.
        this.publish("presence",["left",this.id],true);
        await wait(100);
        this.client.end(true);
      }
      this.connected=false; this.client=null;
    }
  }
  window.SnakeNet=SnakeNet;
  window.SNAKE4_ROOT=ROOT;
})();