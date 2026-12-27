import com.google.zxing.BinaryBitmap;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.client.j2se.BufferedImageLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import java.io.File;
import javax.imageio.ImageIO;

// Optional device check. Use only synthetic payment data in screenshots.
class CheckPaymentQr {
    public static void main(String[] args) throws Exception {
        if (args.length != 2) throw new IllegalArgumentException("Supply screenshot and expected UPI URI");
        var image = ImageIO.read(new File(args[0]));
        var pixels = new BufferedImageLuminanceSource(image);
        var code = new MultiFormatReader().decode(new BinaryBitmap(new HybridBinarizer(pixels)));
        if (!args[1].equals(code.getText())) throw new AssertionError("Decoded UPI URI differs");
        System.out.println("Matched the expected payment URI");
    }
}
