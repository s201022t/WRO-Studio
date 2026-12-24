#pragma once
constexpr int PWM_PWM=1;
extern int duty[2];
struct CytronMD {
    int index;
    CytronMD(int,int a,int):index(a==MOTOR_LEFT_A?0:1){}
    void setSpeed(int pwm){ duty[index]=pwm; }
};
