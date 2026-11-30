// Reference arithmetic copied from pinned League-Soccer SHA
// 087414cde936c3e26ed0b8c244d9d85425ec5657:
// IController::GetReactionTime_ms, PlayerController::GetReactionTime_ms,
// PlayerController::Process, and Match::GetMentalImage.
#include <cmath>
#include <cstdlib>
#include <iostream>
int main(int argc,char**argv){
 if(argc!=7)return 2;
 const float physicalReaction=std::strtof(argv[1],nullptr);
 const float difficulty=std::strtof(argv[2],nullptr);
 const int humanCount=std::atoi(argv[3]);
 const bool lastTouchSelf=std::atoi(argv[4])!=0;
 const bool accidental=std::atoi(argv[5])!=0;
 const int historyCount=std::atoi(argv[6]);
 int reactionTimeMs=int(round(80.0f-physicalReaction*40.0f));
 if(humanCount==0) reactionTimeMs+=(1.0f-difficulty)*100;
 if(lastTouchSelf&&!accidental)reactionTimeMs=0;
 int index=int(round((float)reactionTimeMs/10.0f));
 if(index>=historyCount)index=historyCount-1;
 if(index<0)index=0;
 std::cout<<reactionTimeMs<<" "<<index<<" "<<index*10<<"\n";
}
