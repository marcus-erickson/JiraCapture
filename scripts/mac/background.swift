import AppKit

// Finder positions the app and Applications folder over the arrow.
let size = NSSize(width: 640, height: 442)
let image = NSImage(size: size)
image.lockFocusFlipped(true)
let ink = NSColor(red:0.06, green:0.14, blue:0.28, alpha:1)
let blue = NSColor(red:0.1, green:0.3, blue:0.84, alpha:1)
NSColor(red:0.96, green:0.975, blue:1, alpha:1).setFill()
NSRect(origin:.zero,size:size).fill()
func label(_ text:String, _ y:CGFloat, _ font:NSFont, _ color:NSColor) {
    let attrs:[NSAttributedString.Key:Any] = [.font:font,.foregroundColor:color]
    let w = (text as NSString).size(withAttributes:attrs).width
    (text as NSString).draw(at:NSPoint(x:(size.width-w)/2,y:y),withAttributes:attrs)
}
label("Jira Quick Capture",22,.systemFont(ofSize:26,weight:.bold),ink)
label("Drag the app into Applications",60,.systemFont(ofSize:16,weight:.medium),blue)
let arrow = NSBezierPath()
arrow.move(to:NSPoint(x:275,y:157))
arrow.line(to:NSPoint(x:365,y:157))
arrow.move(to:NSPoint(x:348,y:140))
arrow.line(to:NSPoint(x:365,y:157))
arrow.line(to:NSPoint(x:348,y:174))
arrow.lineWidth = 5
arrow.lineCapStyle = .round
arrow.lineJoinStyle = .round
blue.setStroke()
arrow.stroke()
NSColor(red:0.85,green:0.89,blue:0.96,alpha:1).setFill()
NSRect(x:44,y:256,width:552,height:1).fill()
label("Mac preview  •  Not notarized by Apple",270,.systemFont(ofSize:13,weight:.semibold),ink)
image.unlockFocus()
try NSBitmapImageRep(data:image.tiffRepresentation!)!.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:"target/mac-stage/background.png"))
