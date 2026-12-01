#ifndef PITCH11_LEAGUE_SOCCER_WEB_CONTROLLER_SLOT_HPP
#define PITCH11_LEAGUE_SOCCER_WEB_CONTROLLER_SLOT_HPP

#include <vector>

#include "league-soccer-web-frame-hid.hpp"

// Owns the browser IHIDevice for at least as long as Match/HumanGamer keeps
// its pointer. AppendTo() places it in Match's existing controller vector;
// the host must select the returned controller index for the intended side.
class LSWebControllerSlot {
public:
  LSWebFrameHIDevice& Device() { return device_; }
  const LSWebFrameHIDevice& Device() const { return device_; }

  bool AppendTo(std::vector<IHIDevice*>& controllers) {
    if (appended_)
      return false;
    controllers.push_back(&device_);
    controller_index_ = static_cast<int>(controllers.size()) - 1;
    appended_ = true;
    return true;
  }

  int ControllerIndex() const { return controller_index_; }

private:
  LSWebFrameHIDevice device_;
  int controller_index_ = -1;
  bool appended_ = false;
};

#endif
