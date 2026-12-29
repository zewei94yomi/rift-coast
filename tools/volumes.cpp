// Offline renderer for the atmospheric effects. From the project root, run
// c++ -O3 -std=c++17 tools/volumes.cpp -lwebp -o /tmp/volumes && /tmp/volumes
// Requires libwebp headers. No runtime compiler or 3D API required.
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <thread>
#include <vector>
#include <webp/encode.h>

using namespace std;
constexpr int N=128,mask=N-1;
using Pixel=array<uint8_t,4>;
float field[N*N*N],base[N*N*N];
float sat(float x){return max(0.f,min(1.f,x));}
float mix(float a,float b,float t){return a+(b-a)*t;}
float smooth(float x){return x*x*(3-2*x);}
float sq(float x){return x*x;}
int pos(int i,int j,int k){return (i&mask)+N*((j&mask)+N*(k&mask));}
float lookup(const float *ar,float x,float y,float z,int wrap=mask){
    int i=floorf(x),j=floorf(y),k=floorf(z);
    x-=i;y-=j;z-=k;
    if(wrap!=mask){x=smooth(x);y=smooth(y);z=smooth(z);}
    auto row=[&](int a,int b){return mix(ar[pos(i&wrap,a&wrap,b&wrap)],ar[pos((i+1)&wrap,a&wrap,b&wrap)],x);};
    return mix(mix(row(j,k),row(j+1,k),y),mix(row(j,k+1),row(j+1,k+1),y),z);
}
float fbm(float x,float y,float z){
    return lookup(field,x,y,z)+.16f*lookup(base,x*1.4f,y*1.4f,z*1.4f)+.09f*lookup(base,z*3.1f,x*3.1f,y*3.1f);
}
void initialise(){
    uint32_t state=138257;
    for(auto &f:base){
        state=state*1664525+1013904223;
        f=2.f*(state>>8)/16777216.f-1;
    }
    for(int k=0;k<N;k++)for(int j=0;j<N;j++)for(int i=0;i<N;i++){
        float a=0,gain=1;
        for(float scale=1.f/16;scale<=1;scale*=2){
            a+=lookup(base,i*scale,j*scale,k*scale,int(scale*N)-1)*gain;
            gain*=.682f;
        }
        field[pos(i,j,k)]=a;
    }
}
struct RGB{float r,g,b;};
RGB lerp(RGB a,RGB b,float t){t=sat(t);return {mix(a.r,b.r,t),mix(a.g,b.g,t),mix(a.b,b.b,t)};}
RGB heat(float t){
    if(t<.28f)return lerp({39,31,32},{155,43,10},t/.28f);
    if(t<.54f)return lerp({155,43,10},{255,110,15},(t-.28f)/.26f);
    if(t<.81f)return lerp({255,110,15},{255,208,81},(t-.54f)/.27f);
    return lerp({255,208,81},{255,255,244},(t-.81f)/.25f);
}
struct Ray{
    float r=0,g=0,b=0,a=0;
    void scatter(RGB color,float density){
        float w=(1-a)*sat(density);
        r+=w*color.r;g+=w*color.g;b+=w*color.b;a+=w;
    }
    Pixel end(float opacity){
        if(a*opacity<.004f)return {0,0,0,0};
        return {uint8_t(r/a),uint8_t(g/a),uint8_t(b/a),uint8_t(255*sat(a*opacity))};
    }
};
constexpr int cell=192;
Pixel vapor(int i,int j,int index){
    const RGB shade[]={{14,23,42},{47,78,112},{105,26,5},{15,16,20},{71,49,38},{88,103,114},{36,49,19}};
    const RGB lit[]={{117,148,182},{218,246,255},{255,237,139},{126,112,100},{225,194,144},{255,254,240},{205,248,77}};
    int kind=index/4;
    float x=2.f*(i+.5f)/cell-1.f,y=2.f*(j+.5f)/cell-1.f,r=x*x+y*y;
    if(r>.99f)return {};
    float ox=33*(index%4)+37,oy=22*(index%4)+25;
    Ray ray;
    for(int n=0;n<63&&ray.a<.995f;n++){
        float z=.95f-.03f*n, d=r+z*z;
        if(d>.99f)continue;
        float X=x*59+ox,Y=y*59+oy,Z=21+z*59;
        float f=fbm(X,Y,Z);
        float u=(.53f-d)*1.45f+.42f*f;
        if(u<=0)continue;
        float occ=f-lookup(field,X-4,Y-6,Z+4);
        float lighting=sat(.47f-.42f*y-.31f*x+.19f*z+.46f*occ-.21f*u);
        RGB col=kind==2?heat(.31f+u*.72f+.25f*occ-.22f*d):lerp(shade[kind],lit[kind],lighting);
        ray.scatter(col,u*.19f);
    }
    return ray.end(smooth(sat(1-r))*smooth(sat((1-r)*2.65f)));
}
// Camera looks down across rising air. An incandescent vortex feeds the
// expanding torus from below. Noise flows radially out and rolls over its lip.
constexpr int W=400,H=432,F=40;
struct Plume{
    float t,rise,cap,width,depth,torus,stem,roll;
    Plume(int frame){
        t=.035f+4.48f*sq(frame/39.f);
        float grown=1-expf(-2.74f*t);
        rise=.072f+.83f*(1-expf(-1.26f*t))+.075f*t;
        cap=.11f+.202f*grown+.017f*t;
        width=.105f+.247f*grown+.023f*t;
        depth=cap*(1.19f-.39f*grown);
        torus=.335f*grown+.017f*t;
        stem=.125f+.021f*t;
        roll=1.4f*log1pf(t*3.4f);
    }
    Pixel operator()(int i,int j)const{
        float x=2.f*(i+.5f)/W-1;
        float y=(H*.805f-j-.5f)*2/W;
        if(y>rise+depth+.29f||y<-.32f)return {};
        Ray ray;
        float drift=.056f*t*y;
        x-=drift;
        float rr=x*x;
        float bound=max(.33f,torus+width+.16f);
        if(fabsf(x)>bound)return {};
        float step=.010f;
        float jitter=base[pos(i,j,21)]*.48f;
        for(float z=bound+jitter*step;z>-bound&&ray.a<.998f;z-=step){
            float rad=sqrtf(rr+z*z);
            float h=y+z*.22f;
            float a=h-rise;

            float core=1-sq(rad/(width+torus*.62f))-sq((a-.045f)/depth);
            float curl=rad-torus;
            float billow=1-sq(curl/(.82f*width))-sq(a/(depth*.85f));
            float feed=1-sq(rad/(stem+max(0.f,a+.31f)*.42f+.12f*expf(-h*13)))-sq((h-.48f*rise)/(rise*.67f));
            if(h<-.08f)continue;
            bool column=feed>max(core,billow);
            // Large rising scallops beneath the fine filament layer.
            float plumes=lookup(field,60*x+78,60*a+47-3*t,60*z+31);
            float shape=max({feed,billow+.31f*plumes,core+.29f*plumes});
            if(shape<-.83f)continue;
            float angle=roll*.62f*smooth(sat((a+.46f)*1.74f));
            float rx=cosf(angle),ry=sinf(angle);
            float ring=(curl*rx+a*ry+torus)/max(.01f,rad);
            float X=x*ring*95+30,Z=z*ring*95+48,Y=(a*rx-curl*ry)*95+57-4*t;
            float blend=smooth(sat((-a-.08f)*3.3f));
            X=mix(X,x*115+42,blend);Z=mix(Z,z*115+48,blend);
            Y=mix(Y,h*85-19*roll,blend);
            float warp=lookup(field,X*.52f,Y*.52f,Z*.52f);
            X+=warp*4.1f;Z-=warp*2.7f;Y+=5*warp;
            // Turbulence near the skin breaks up the otherwise smooth cap.
            float curls=lookup(field,x*168+43,a*168+67-6*t,z*168+78);
            float detail=lookup(field,X*2.75f,Y*2.75f,Z*2.75f);
            float f=fbm(X,Y,Z)+.36f*curls+.32f*detail;
            float density=shape+.58f*f+.19f*warp;
            if(density<.012f)continue;
            float diffuse=f-lookup(field,X-4,Y+6,Z+3)-.32f*lookup(field,X*2.75f-3,Y*2.75f+6,Z*2.75f+4);
            float rim=sat(.38f+.19f*plumes+diffuse*.52f+.49f*(a/depth)-.32f*x-.21f*density);
            float ambient=column?.25f:.12f;
            RGB ash=lerp({18,15,19},{151,130,111},rim*(.71f+ambient));
            float flicker=lookup(field,X*1.6f,Y*1.6f-11*t,Z*1.6f);
            float fire=.26f-.19f*f+.17f*flicker+.22f*shape+.41f*diffuse-.085f*curls-.075f;
            fire+=.87f*expf(-t*1.12f)+.16f-.177f*t;
            fire-=column?.036f+.4f*max(0.f,.5f-h):.35f*a/depth+.12f*rad;
            fire+=.17f*expf(-38*sq(a+.13f));
            auto col=lerp(ash,heat(fire),sat(fire*4.2f));
            float densityScale=column?.28f:.295f;
            ray.scatter(col,density*densityScale*sat((h+.08f)*10));
        }
        return ray.end(smooth(sat((1.f-fabsf(x+drift))*6))*smooth(sat((1.72f-y)*7)));
    }
};
template<typename Shader> void bake(const char *path,int nx,int ny,int w,int h,Shader shader){
    vector<Pixel> pixels(nx*ny*w*h);
    atomic<int> next(0);
    vector<thread> workers;
    for(unsigned t=0;t<min(8u,max(1u,thread::hardware_concurrency()));t++)
        workers.emplace_back([&]{
            for(int tile=next++;tile<nx*ny;tile=next++){
                auto render=shader(tile);
                for(int j=0;j<h;j++)for(int i=0;i<w;i++)
                    pixels[((tile/nx)*h+j)*w*nx+(tile%nx)*w+i]=render(i,j);
            }
        });
    for(auto &worker:workers)worker.join();
    uint8_t *encoded=nullptr;
    size_t bytes=WebPEncodeRGBA((const uint8_t*)pixels.data(),nx*w,ny*h,nx*w*4,92,&encoded);
    FILE *file=fopen(path,"wb");
    if(!file||!bytes||fwrite(encoded,1,bytes,file)!=bytes)abort();
    fclose(file);WebPFree(encoded);
}
int main(int argc,char**argv){
    initialise();
    bake("public/assets/vapor.webp",4,7,cell,cell,[](int k){return [=](int i,int j){return vapor(i,j,k);};});
    if(argc>1) {
        bake("cloud-preview.webp",3,2,W,H,[](int k){return Plume(4+6*k);});
    }else bake("public/assets/mushroom.webp",8,F/8,W,H,[](int k){return Plume(k);});
}
