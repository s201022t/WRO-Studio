// WRO Studio の導入確認専用。MOTION、外部コード、ファイルは読み込まない。
#include <cstdio>
int main() {
    puts("READY sample");
    fflush(stdout);
    char line[1024];
    for (unsigned i=0;i<5000 && fgets(line,sizeof line,stdin);++i) {
        unsigned seq;
        double mm;
        if (sscanf(line,"%u%lf",&seq,&mm)!=2 || seq!=i) return 3;
        const double pwm=mm<140 ? .20 : 0;
        const bool done=mm>=140 && i>3500;
        printf("%u %.2f %.2f 0 0 1 %d 0\n",i,pwm,pwm,int(done));
        fflush(stdout);
        if(done) return 0;
    }
    return 5;
}
