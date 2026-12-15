class ReadingRoomChannel < ApplicationCable::Channel
  def subscribed
    stream_from "reading_room"
  end
end
