"""Count faces in an image with OpenCV's built-in cascade. Prints an integer."""
import sys
import cv2

path = sys.argv[1]
image = cv2.imread(path)
if image is None:
    print(0)
    raise SystemExit
gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
total = 0
for name in ("haarcascade_frontalface_default.xml", "haarcascade_profileface.xml"):
    cascade = cv2.CascadeClassifier("/usr/share/opencv4/haarcascades/" + name)
    found = cascade.detectMultiScale(gray, scaleFactor=1.12, minNeighbors=4, minSize=(28, 28))
    total += len(found)
print(total)
