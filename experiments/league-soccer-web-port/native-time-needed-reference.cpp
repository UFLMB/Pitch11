// Native reference harness for the pinned League-Soccer AI_GetTimeNeededForDistance_ms.
// The estimator body and float operation order are copied from upstream commit
// 087414cde936c3e26ed0b8c244d9d85425ec5657. Vector3 primitives below mirror
// src/base/math/vector3.hpp's float operators/GetLength/GetNormalized behavior.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <iostream>

struct V3 {
  float x, y, z;
  V3(float a=0, float b=0, float c=0): x(a), y(b), z(c) {}
  V3 operator+(const V3& b) const { return {x+b.x,y+b.y,z+b.z}; }
  V3 operator-(const V3& b) const { return {x-b.x,y-b.y,z-b.z}; }
  V3 operator*(float s) const { return {x*s,y*s,z*s}; }
  V3& operator+=(const V3& b) { x+=b.x; y+=b.y; z+=b.z; return *this; }
  float GetLength() const {
    float n=std::sqrt(x*x+y*y+z*z);
    if(n<0.000001f) n=0.0f;
    return n;
  }
  V3 GetNormalized(const V3& fallback) const {
    if(std::fabs(x)<0.000001f && std::fabs(y)<0.000001f && std::fabs(z)<0.000001f)
      return fallback;
    float inv=1.0f/std::sqrt(x*x+y*y+z*z);
    return {x*inv,y*inv,z*inv};
  }
};
static constexpr float idleDribbleSwitch=1.8f;
static float clampf(float v,float lo,float hi) { return std::max(lo,std::min(hi,v)); }
struct TimeNeeded { unsigned int usual_ms=0, optimistic_ms=0; };

TimeNeeded reference(const V3& playerPos,const V3& playerMovement,const V3& targetPos,
                     float maxVelocity,bool precise,int maxTime_ms) {
  TimeNeeded result;
  float optimizeDist=16.0f;
  if(precise) optimizeDist=48.0f;
  float initialDist=(playerPos-targetPos).GetLength();
  unsigned int defaultOptimizedTime_ms=int(std::round(
    (targetPos-(playerPos+playerMovement*0.2f)).GetLength()/(maxVelocity*0.75f)*1000));
  if(initialDist>optimizeDist) {
    result.usual_ms=defaultOptimizedTime_ms;
    result.optimistic_ms=result.usual_ms-200;
    return result;
  }
  V3 currentPos=playerPos;
  V3 currentMovement=playerMovement;
  float ffo=0.1f;
  if(currentMovement.GetLength()>idleDribbleSwitch) {
    currentPos += currentMovement.GetNormalized(V3(0,0,0))*ffo;
    currentPos += currentMovement*0.01f;
  } else {
    currentPos += (targetPos-playerPos).GetNormalized(V3(0,0,0))*ffo;
  }
  unsigned int currentTime_ms=0;
  const unsigned int timeStep_ms=10, changeTime_ms=700;
  float radius_usual=0.28f, radius_optimistic=0.9f;
  float resultingRadius_usual=radius_usual;
  bool foundOptimisticTime=false;
  float adaptedMaxVelocity=maxVelocity*0.94f;
  while(true) {
    float bias=clampf(float(currentTime_ms)/float(changeTime_ms),0.0f,1.0f);
    if(bias>=1.0f) {
      float remainingDistance_usual=clampf((targetPos-currentPos).GetLength()-radius_usual,0.0f,100000.0f);
      result.usual_ms=currentTime_ms+(remainingDistance_usual/adaptedMaxVelocity)*1000;
      resultingRadius_usual=radius_usual+remainingDistance_usual;
      if(!foundOptimisticTime) {
        float remainingDistance_optimistic=clampf((targetPos-currentPos).GetLength()-radius_optimistic,0.0f,100000.0f);
        result.optimistic_ms=currentTime_ms+(remainingDistance_optimistic/adaptedMaxVelocity)*1000;
      }
      break;
    } else {
      currentMovement.x=playerMovement.x*(1.0f-bias);
      currentMovement.y=playerMovement.y*(1.0f-bias);
      currentPos.x+=currentMovement.x*timeStep_ms*0.001f;
      currentPos.y+=currentMovement.y*timeStep_ms*0.001f;
      radius_usual+=adaptedMaxVelocity*bias*timeStep_ms*0.001f;
      radius_optimistic+=adaptedMaxVelocity*bias*timeStep_ms*0.001f;
      float targetDistance=(targetPos-currentPos).GetLength();
      if((targetDistance<radius_optimistic ||
          (maxTime_ms!=-1 && currentTime_ms>(unsigned int)maxTime_ms)) && !foundOptimisticTime) {
        result.optimistic_ms=currentTime_ms;
        foundOptimisticTime=true;
      }
      if(targetDistance<radius_usual ||
         (maxTime_ms!=-1 && currentTime_ms>(unsigned int)maxTime_ms)) {
        resultingRadius_usual=radius_usual;
        result.usual_ms=currentTime_ms;
        break;
      }
    }
    currentTime_ms+=timeStep_ms;
  }
  if(maxTime_ms!=-1 && currentTime_ms>(unsigned int)maxTime_ms) {
    result.usual_ms=std::max(defaultOptimizedTime_ms,(currentTime_ms+100)*2);
    if(!foundOptimisticTime) result.optimistic_ms=result.usual_ms;
    return result;
  }
  if(result.usual_ms==0) {
    result.usual_ms=int(std::round(clampf((targetPos-playerPos).GetLength()/resultingRadius_usual,0.0f,1.0f)*10));
    result.optimistic_ms=result.usual_ms;
  }
  return result;
}
int main(int argc,char** argv) {
  if(argc!=13) return 2;
  float v[10]; for(int i=1;i<=10;i++) v[i-1]=std::strtof(argv[i],nullptr);
  bool precise=std::atoi(argv[11])!=0;
  int maxTime=std::atoi(argv[12]);
  auto r=reference(V3(v[0],v[1],v[2]),V3(v[3],v[4],v[5]),V3(v[6],v[7],v[8]),v[9],precise,maxTime);
  std::cout<<r.usual_ms<<" "<<r.optimistic_ms<<"\n";
}
