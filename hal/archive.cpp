#include "drive.cpp"
#include "gyro.h"
CS cs;
int duty[2]{};
static unsigned stepId=0;
static int counts[2], zero[2], samples[4];
static float angle,rate;
static uint32_t us;
static void input(){
    unsigned i;float distance,l,r;
    if(std::scanf("%u%f%f%f%f%f%d%d%d%d%d%d",&i,&distance,&angle,&rate,&l,&r,
                  counts,counts+1,samples,samples+1,samples+2,samples+3)!=12 || i!=stepId) std::exit(4);
}
static void exchange(bool done){
    std::printf("%u %.8f %.8f 0 0 1 %d 0\n",stepId,duty[0]/255.,duty[1]/255.,int(done));
    std::fflush(stdout);
    if(!done){ if(++stepId>=120000) std::exit(5); input(); }
}
uint32_t micros(){return us;}
void delayMicroseconds(unsigned long t){
    us+=t;
    while(us/1000>stepId){exchange(false);serviceTLineColorRead();}
}
void delay(unsigned long t){ delayMicroseconds(1000*t); }
int analogRead(int pin){return (4095-samples[pin==REFLECT_LEFT_PIN?1:2])/4;}
void getEncoderCounts(long& l,long& r){l=counts[0]-zero[0];r=counts[1]-zero[1];}
void resetEncoder(){zero[0]=counts[0];zero[1]=counts[1];}
float getAverageDistance(){long l,r;getEncoderCounts(l,r);return (l+r)*.5f*MM_PER_COUNT;}
float getGyroAngle(){return angle;}
float getGyroRate(){return rate;}
bool isEmergencyStopRequested(){return false;}
void emergencyStop(){std::exit(6);}
#include "selected.h"
int main(){
    std::puts("READY archive");std::fflush(stdout);
    input();
    try{runRobot();}catch(const char* reason){std::puts(reason);return 7;}
    duty[0]=duty[1]=0;
    exchange(true);
}
