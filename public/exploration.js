// One bit per sample. A 168×168 campaign uses 126 KiB of exploration
// history. The server sends only the team's terrain memory on reconnection.
const scale=6
export class Grid {
  constructor(size){
    this.version=0
    this.centres=new Uint8Array(size*size)
    this.width=size*scale
    this.stride=Math.ceil(this.width/32)
    this.known=new Uint32Array(this.width*this.stride)
  }
  has(x,y){
    // The centres of ore patches lie between two terrain samples. Preserve
    // their exact contact history even at the outer edge of a sensor.
    if(x%1===.5&&y%1===.5&&x<this.width/scale&&y<this.width/scale&&this.centres)
      return !!this.centres[Math.floor(y)*(this.width/scale)+Math.floor(x)]
    const col=Math.floor(x*scale),row=Math.floor(y*scale)
    return col>=0&&col<this.width&&row>=0&&row<this.width&&
      !!(this.known[row*this.stride+(col>>5)]&(1<<(col&31)))
  }
  circle({x,y},radius,bits=this.known){
    if(bits===this.known){
      this.version++
      const size=this.width/scale
      for(let row=Math.max(0,Math.ceil(y-radius-.5));row<size&&row<=y+radius-.5;row++){
        const d=Math.sqrt(Math.max(0,radius*radius-(row+.5-y)**2))
        const a=Math.max(0,Math.ceil(x-.5-d)),b=Math.min(size-1,Math.floor(x-.5+d))
        if(a<=b)this.centres.fill(1,row*size+a,row*size+b+1)
      }
    }
    // Fill sample centres inside the simulation circle. Repeated coverage
    // of a stationary unit or overlapping armies must never grow its radius.
    const u=x*scale-.5,v=y*scale-.5,r=radius*scale,edge=this.width-1
    const end=Math.min(edge,Math.floor(v+r))
    for(let row=Math.max(0,Math.ceil(v-r));row<=end;row++){
      const d=Math.sqrt(Math.max(0,r*r-(row-v)**2))
      const a=Math.max(0,Math.ceil(u-d)),b=Math.min(edge,Math.floor(u+d))
      if(b<a)continue
      const start=row*this.stride+(a>>5),finish=row*this.stride+(b>>5)
      const left=-1<<(a&31),right=0xffffffff>>>(31-(b&31))
      if(start===finish)bits[start]|=left&right
      else{
        bits[start]|=left
        bits[finish]|=right
        if(start+1<finish)bits.fill(0xffffffff,start+1,finish)
      }
    }
  }
  restoreCentres(){
    if(!this.centres)return
    const size=this.width/scale
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const col=x*scale+scale/2,row=y*scale+scale/2
      if(this.known[row*this.stride+(col>>5)]&(1<<(col&31)))this.centres[y*size+x]=1
    }
  }
  restore(encoded){
    if(!encoded||encoded.length!==Math.ceil(this.known.byteLength/3)*4)return
    const bytes=atob(encoded)
    if(bytes.length!==this.known.byteLength)return
    this.version++
    const target=new Uint8Array(this.known.buffer)
    for(let i=0;i<target.length;i++)target[i]|=bytes.charCodeAt(i)
    this.restoreCentres()
  }
}
