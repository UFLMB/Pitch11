#include "league-soccer-mental-image-history.hpp"

#include <cassert>
#include <cstdint>

struct SnapshotFixture {
  std::uint64_t tick = 0;
  std::uint64_t actualTimeMs = 0;
};

int main() {
  LeagueSoccerMentalImageHistory<SnapshotFixture> history;

  // Empty history is a safe invalid view; no synthetic image is produced.
  assert(history.Empty());
  assert(!history.Get(0));

  // Match::Process inserts newest at index zero and retains 30 entries.
  for (std::uint64_t tick = 0; tick < 35; ++tick) {
    history.PushLatest({tick, tick * 10});
    assert(history.Size() <= 30);
  }
  assert(history.Size() == 30);

  auto latest = history.Get(0);
  assert(latest && latest.index == 0 && latest.timeStampNegMs == 0);
  assert(latest.snapshot->tick == 34);

  // The upstream float round(history_ms / 10.0) behavior is preserved.
  auto roundedUp = history.Get(15);
  assert(roundedUp && roundedUp.index == 2);
  assert(roundedUp.timeStampNegMs == 20);
  assert(roundedUp.snapshot->tick == 32);

  auto roundedDown = history.Get(14);
  assert(roundedDown && roundedDown.index == 1);
  assert(roundedDown.timeStampNegMs == 10);
  assert(roundedDown.snapshot->tick == 33);

  // Negative requests clamp to the latest snapshot.
  auto negative = history.Get(-100);
  assert(negative && negative.index == 0);
  assert(negative.snapshot->tick == 34);

  // Requests older than retained history clamp to the oldest retained image.
  auto oldest = history.Get(10000);
  assert(oldest && oldest.index == 29);
  assert(oldest.timeStampNegMs == 290);
  assert(oldest.snapshot->tick == 5);

  // Clear is used when Match::ResetSituation clears MentalImage history.
  history.Clear();
  assert(history.Empty());
  assert(history.Size() == 0);
  assert(!history.Get(10));

  // Reuse after reset starts with the newly pushed snapshot as index zero.
  history.PushLatest({99, 990});
  auto reset = history.Get(0);
  assert(reset && reset.snapshot->tick == 99);
  assert(reset.timeStampNegMs == 0);

  return 0;
}
