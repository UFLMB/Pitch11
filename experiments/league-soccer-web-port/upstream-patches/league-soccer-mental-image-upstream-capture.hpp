#ifndef PITCH11_LEAGUE_SOCCER_MENTAL_IMAGE_UPSTREAM_CAPTURE_HPP
#define PITCH11_LEAGUE_SOCCER_MENTAL_IMAGE_UPSTREAM_CAPTURE_HPP

#include "league-soccer-mental-image-player-capture.hpp"

namespace league_soccer_mental_image_upstream {

inline LSMentalImageSnapshot& Snapshot() {
  static LSMentalImageSnapshot snapshot{};
  return snapshot;
}

inline const LSMentalImageSnapshot* Data() { return &Snapshot(); }

}  // namespace league_soccer_mental_image_upstream

#endif
