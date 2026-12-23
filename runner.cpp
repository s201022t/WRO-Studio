#include <cstdio>
#include <cstring>
#include "settings.h"
#include "program.h"

int main(int argc, char** argv) {
    MyProgram plan;
    plan.runMyProgram();
    auto c = cfg::c;
    auto line = cfg::line;
    const bool virtualTarget = argc == 2 && !std::strcmp(argv[1],"synthetic");
    if (virtualTarget) {
        // 合成試験専用。実機の設定ファイルには書き込まない。
        ml::Model motor{.08f,.0023f,.000184f,.001f,.001f};
        c = {.463759f,.463759f,170,motor,motor,6,6,.1f,.30f,1,.3f,10,3};
        for (int i=0;i<4;i++) { line.white[i]=4095; line.black[i]=0; }
        line.kp=1;
    }
    if (!plan.prepare(c,line,virtualTarget ? true : cfg::servoPowerVerified)) {
        std::printf("REJECT %u %d\n",plan.size,int(plan.fault));
        return 2;
    }
    ml::Executor executor;
    std::printf("READY %u\n",plan.size);
    std::fflush(stdout);
    for (unsigned i=0; i<120000; ++i) {
        unsigned seq;
        uint16_t adc[4];
        ml::State s{};
        if (std::scanf("%u%f%f%f%f%f%d%d%hu%hu%hu%hu",&seq,&s.x,&s.yaw,&s.rate,&s.vl,&s.vr,
            &s.countL,&s.countR,&adc[0],&adc[1],&adc[2],&adc[3])!=12 || seq!=i) return 3;
        auto out=executor.tick(plan,c,line,s,adc,i*.001f,.001f);
        std::printf("%u %.9g %.9g %u %u %d %d %d\n",i,out.l,out.r,out.servoChannel,
                    out.pulseUs,int(out.segment),int(out.done),int(out.fault));
        std::fflush(stdout);
        if(out.fault!=ml::Good) return 4;
        if(out.done) return 0;
    }
    return 5;
}

