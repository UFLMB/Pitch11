#pragma once

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <vector>

// Pointer-free history storage matching the pinned upstream Match::Process()
// MentalImage insertion and Match::GetMentalImage() lookup semantics.
// Snapshot is a value type owned by the headless simulation boundary.
template <typename Snapshot>
class LeagueSoccerMentalImageHistory {
 public:
  static constexpr int kSampleIntervalMs = 10;
  static constexpr std::size_t kMaxSnapshots = 30;

  struct View {
    const Snapshot* snapshot = nullptr;
    std::size_t index = 0;
    unsigned int timeStampNegMs = 0;

    explicit operator bool() const { return snapshot != nullptr; }
  };

  void PushLatest(const Snapshot& snapshot) {
    snapshots_.insert(snapshots_.begin(), snapshot);
    if (snapshots_.size() > kMaxSnapshots) snapshots_.pop_back();
  }

  void Clear() { snapshots_.clear(); }

  std::size_t Size() const { return snapshots_.size(); }
  bool Empty() const { return snapshots_.empty(); }

  // Upstream computes int(round(float(history_ms) / 10.0)), clamps the
  // index to [0, size-1], then sets timeStampNeg_ms = index * 10.
  // Empty history is represented safely as an invalid view; upstream callers
  // currently require a non-empty history before requesting a MentalImage.
  View Get(int historyMs) const {
    if (snapshots_.empty()) return {};

    int index = static_cast<int>(
        std::round(static_cast<float>(historyMs) / 10.0f));
    if (index >= static_cast<int>(snapshots_.size())) {
      index = static_cast<int>(snapshots_.size()) - 1;
    }
    if (index < 0) index = 0;

    const auto resolved = static_cast<std::size_t>(index);
    return {&snapshots_[resolved], resolved,
            static_cast<unsigned int>(resolved * kSampleIntervalMs)};
  }

 private:
  std::vector<Snapshot> snapshots_;
};
